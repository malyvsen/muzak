import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { composeAmbientPiece } from "./ambient/compose";
import * as compositionsModule from "./compositions";
import {
	type Composition,
	compositionForGenre,
	type MusicEvent,
} from "./compositions";
import {
	Engine,
	RETIRED_TAIL_MS,
	SLICES_PER_BEAT,
	SWITCH_FADE_SECONDS,
	volumeToDb,
} from "./engine";
import {
	expectDispatchedInOrder,
	type FakeSampler,
	type FakeToneRecord,
	MONO_KINDS,
	makeSampler,
	nodesOf,
	recordDispatch,
	scheduledTimes,
	toSampler,
} from "./fakeTone";
import { type GenreId, genreById, genres } from "./genres";
import { JAZZ_TEMPO_MAX, JAZZ_TEMPO_MIN } from "./jazz/theory";
import { NOCTURNE_TEMPO_MAX, NOCTURNE_TEMPO_MIN } from "./nocturne/theory";
import type { SampleInstrument } from "./samples";
import { composeSonatina } from "./sonatina/compose";
import { SONATINA_TEMPO_MAX, SONATINA_TEMPO_MIN } from "./sonatina/theory";

const toneFakes = vi.hoisted(() => ({
	nodes: [] as FakeToneRecord[],
	start: vi.fn(),
	transport: {
		bpm: { value: 0 },
		cancel: vi.fn(),
		start: vi.fn(),
		stop: vi.fn(),
	},
}));

vi.mock("tone", async (importOriginal) => {
	const actual = await importOriginal<typeof import("tone")>();
	const { createFakeNodeClass } = await import("./fakeTone");
	const node = (kind: string) => createFakeNodeClass(kind, toneFakes.nodes);
	return {
		...actual,
		Analyser: node("Analyser"),
		Filter: node("Filter"),
		Gain: node("Gain"),
		Loop: node("Loop"),
		MembraneSynth: node("MembraneSynth"),
		MonoSynth: node("MonoSynth"),
		NoiseSynth: node("NoiseSynth"),
		PolySynth: node("PolySynth"),
		Reverb: node("Reverb"),
		Synth: node("Synth"),
		Frequency: (...args: unknown[]) => ({
			toNote: () => `note-${String(args[0])}`,
		}),
		dbToGain: (db: number) => 10 ** (db / 20),
		gainToDb: (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain)),
		getDestination: () => ({}),
		getTransport: () => toneFakes.transport,
		start: toneFakes.start,
	};
});

const samplerMocks = vi.hoisted(() => ({
	ensureAllSamplers: vi.fn(),
	ensureSampler: vi.fn(),
}));

vi.mock("./samplerCache", () => samplerMocks);

const compositionMocks = vi.hoisted(() => ({
	queue: [] as Composition[],
}));

vi.mock("./compositions", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./compositions")>();
	return {
		...actual,
		compositionForGenre: (id: GenreId) => {
			if (compositionMocks.queue.length > 0) {
				const next = compositionMocks.queue.shift();
				if (next === undefined) {
					throw new Error(`${id} queue empty`);
				}
				return next;
			}
			return actual.compositionForGenre(id);
		},
	};
});

let bassSampler: FakeSampler;
let celloSampler: FakeSampler;
let pianoSampler: FakeSampler;
let trumpetSampler: FakeSampler;
let violinSampler: FakeSampler;
let fakeBank: Record<SampleInstrument, FakeSampler>;

const ALL_INSTRUMENTS: SampleInstrument[] = [
	"piano",
	"bass",
	"cello",
	"trumpet",
	"violin",
];

beforeEach(() => {
	vi.clearAllMocks();
	toneFakes.nodes.length = 0;
	compositionMocks.queue.length = 0;
	bassSampler = makeSampler();
	celloSampler = makeSampler();
	pianoSampler = makeSampler();
	trumpetSampler = makeSampler();
	violinSampler = makeSampler();
	fakeBank = {
		bass: bassSampler,
		cello: celloSampler,
		piano: pianoSampler,
		trumpet: trumpetSampler,
		violin: violinSampler,
	};
	samplerMocks.ensureSampler.mockImplementation(
		(instrument: SampleInstrument) =>
			Promise.resolve(toSampler(fakeBank[instrument])),
	);
	samplerMocks.ensureAllSamplers.mockImplementation(() =>
		Promise.all(
			ALL_INSTRUMENTS.map((instrument) =>
				samplerMocks.ensureSampler(instrument),
			),
		),
	);
});

function loopCallback(): (time: number) => void {
	const loops = toneFakes.nodes.filter((node) => node.kind === "Loop");
	const last = loops[loops.length - 1];
	if (last === undefined) {
		throw new Error("No Tone.Loop created");
	}
	const callback = last.args[0] as (time: number) => void;
	if (typeof callback !== "function") {
		throw new Error("Tone.Loop created without a tick callback");
	}
	return callback;
}

function loops(): { dispose: Mock; start: Mock; stop: Mock }[] {
	return toneFakes.nodes
		.filter((node) => node.kind === "Loop")
		.map((node) => node.instance);
}

function liveLoops(): { dispose: Mock; start: Mock; stop: Mock }[] {
	return loops().filter(
		(loop) =>
			loop.start.mock.calls.length === 1 &&
			loop.dispose.mock.calls.length === 0,
	);
}

function loopIntervals(): unknown[] {
	return toneFakes.nodes
		.filter((node) => node.kind === "Loop")
		.map((node) => node.args[1]);
}

function deferSamplerLoads(): () => void {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	samplerMocks.ensureSampler.mockImplementation(
		(instrument: SampleInstrument) =>
			gate.then(() => toSampler(fakeBank[instrument])),
	);
	return release;
}

async function startEngine(id: GenreId): Promise<Engine> {
	const engine = new Engine();
	await engine.setGenre(id);
	await engine.start();
	return engine;
}

function transportTempo(): number {
	return toneFakes.transport.bpm.value;
}

// Sixth-beat slice helpers: fake time advances one slice per tick.
function sliceTime(start: number, spb: number, slice: number): number {
	return start + (slice * spb) / SLICES_PER_BEAT;
}

function tickPiece(
	tick: (time: number) => void,
	beats: number,
	spb: number,
	start: number,
): number {
	for (let slice = 0; slice < Math.round(beats * SLICES_PER_BEAT); slice += 1) {
		tick(sliceTime(start, spb, slice));
	}
	return start + beats * spb;
}

function chainingPiece(tempo: number, bassMidi: number): Composition {
	const events: MusicEvent[] = [];
	for (let beat = 0; beat < 8; beat += 1) {
		events.push({
			duration: 0.9,
			kind: "tone",
			midi: bassMidi,
			time: beat,
			velocity: 0.6,
			voice: "bass",
		});
		events.push({ kind: "kick", time: beat, velocity: 0.45 });
	}
	for (const offset of [
		0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5,
	]) {
		events.push({ kind: "hat", time: offset, velocity: 0.35 });
	}
	for (const offset of [2, 6]) {
		events.push({ kind: "clap", time: offset, velocity: 0.42 });
	}
	for (const midi of [60, 64, 67]) {
		events.push({
			duration: 0.7,
			kind: "tone",
			midi,
			time: 0,
			velocity: 0.5,
			voice: "lead",
		});
	}
	for (const midi of [60, 64, 67]) {
		events.push({
			duration: 0.7,
			kind: "tone",
			midi,
			time: 4,
			velocity: 0.5,
			voice: "lead",
		});
	}
	for (const [time, midi] of [
		[0, 72],
		[2, 74],
		[4, 76],
	] as const) {
		events.push({
			duration: 0.45,
			kind: "tone",
			midi,
			time,
			velocity: 0.58,
			voice: "trumpet",
		});
	}
	return { beats: 8, events, tempo };
}

function popFixture(beats: number, tempo: number): Composition {
	const events: MusicEvent[] = [];
	for (let bar = 0; bar < beats / 4; bar += 1) {
		const start = bar * 4;
		events.push({
			duration: 1.8,
			kind: "tone",
			midi: 48,
			time: start,
			velocity: 0.6,
			voice: "bass",
		});
		events.push({
			duration: 1.8,
			kind: "tone",
			midi: 55,
			time: start + 2,
			velocity: 0.48,
			voice: "bass",
		});
		for (const midi of [60, 64, 67]) {
			events.push({
				duration: 0.4,
				kind: "tone",
				midi,
				time: start + 0.5,
				velocity: 0.43,
				voice: "pad",
			});
		}
		events.push({
			duration: 1.5,
			kind: "tone",
			midi: 72 + bar,
			time: start,
			velocity: 0.58,
			voice: "lead",
		});
		for (const offset of [0, 1, 2, 3]) {
			events.push({ kind: "kick", time: start + offset, velocity: 0.7 });
		}
		for (const offset of [1, 3]) {
			events.push({ kind: "clap", time: start + offset, velocity: 0.5 });
		}
		for (const offset of [0.5, 1.5, 2.5, 3.5]) {
			events.push({ kind: "hat", time: start + offset, velocity: 0.4 });
		}
	}
	return { beats, events, tempo };
}

function allScheduledTimes(): number[] {
	const times: number[] = [
		...celloSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		),
		...pianoSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		),
		...violinSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		),
		...trumpetSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		),
	];
	for (const node of nodesOf(toneFakes.nodes, "MembraneSynth")) {
		for (const call of node.triggerAttackRelease.mock.calls) {
			times.push(call[2] as number);
		}
	}
	for (const node of nodesOf(toneFakes.nodes, "NoiseSynth")) {
		for (const call of node.triggerAttackRelease.mock.calls) {
			times.push(call[1] as number);
		}
	}
	return times;
}

describe("volumeToDb", () => {
	test("maps slider 0–100 to decibels", () => {
		expect(volumeToDb(100)).toBe(0);
		expect(volumeToDb(50)).toBeLessThan(0);
		expect(volumeToDb(50)).toBeGreaterThan(volumeToDb(10));
		expect(volumeToDb(0)).toBe(-Infinity);
	});

	test("clamps outside the slider range", () => {
		expect(volumeToDb(140)).toBe(0);
		expect(volumeToDb(-20)).toBe(-Infinity);
	});
});

describe("Engine", () => {
	test("reports no analysers before start", () => {
		expect(new Engine().getAnalyser()).toBeNull();
	});

	test("accepts settings while stopped without loading samplers", async () => {
		const engine = new Engine();
		engine.setVolume(42);
		await engine.setGenre("techno");
		expect(engine.getAnalyser()).toBeNull();
		expect(samplerMocks.ensureSampler).not.toHaveBeenCalled();
		expect(samplerMocks.ensureAllSamplers).not.toHaveBeenCalled();
	});

	test("logs failures instead of throwing", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const bogus: string = "chiptune";
			await new Engine().setGenre(bogus as GenreId);
			expect(error).toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});

	test("start preloads all samplers before starting the transport", async () => {
		const releaseLoad = deferSamplerLoads();
		const engine = new Engine();
		await engine.setGenre("sonatina");
		const pending = engine.start();
		expect(toneFakes.transport.start).not.toHaveBeenCalled();
		// Let start reach the warmup so every sampler load is requested.
		await Promise.resolve();
		await Promise.resolve();
		expect(samplerMocks.ensureAllSamplers).toHaveBeenCalledTimes(1);
		for (const instrument of ALL_INSTRUMENTS) {
			expect(samplerMocks.ensureSampler).toHaveBeenCalledWith(instrument);
		}
		expect(toneFakes.transport.start).not.toHaveBeenCalled();
		releaseLoad();
		await pending;
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(engine.getAnalyser()).not.toBeNull();
	});

	test("loop interval stays in musical time across genres", async () => {
		const engine = await startEngine("nocturne");
		expect(loopIntervals()).toEqual(["16t"]);
		await engine.setGenre("techno");
		// Sixth-beat slices for every genre despite 58 BPM -> 128 BPM.
		expect(loopIntervals()).toEqual(["16t", "16t"]);
		await engine.setGenre("sonatina");
		await engine.setGenre("jazz");
		expect(loopIntervals()).toEqual(["16t", "16t", "16t", "16t"]);
		engine.stop();
	});

	test("genre switches keep one running loop started at the transport position", async () => {
		const engine = await startEngine("sonatina");
		expect(loops()).toHaveLength(1);
		expect(loops()[0]?.start.mock.calls[0]).toEqual([0]);
		await engine.setGenre("techno");
		expect(loops()).toHaveLength(2);
		const running = liveLoops();
		expect(running).toHaveLength(1);
		// Replacement starts at the running transport position, not a stale 0.
		expect(running[0]?.start.mock.calls[0]).toEqual([]);
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		engine.stop();
	});

	test.each(genres.map((genre) => genre.id))(
		"%s start preloads every sampler",
		async (id: GenreId) => {
			await startEngine(id);
			expect(samplerMocks.ensureAllSamplers).toHaveBeenCalledTimes(1);
			for (const instrument of ALL_INSTRUMENTS) {
				expect(samplerMocks.ensureSampler).toHaveBeenCalledWith(instrument);
			}
			expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		},
	);

	test("start failure propagates after logging", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			samplerMocks.ensureAllSamplers.mockRejectedValueOnce(
				new Error("offline"),
			);
			const engine = new Engine();
			await engine.setGenre("sonatina");
			await expect(engine.start()).rejects.toThrow("offline");
			expect(error).toHaveBeenCalled();
			expect(toneFakes.transport.start).not.toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});

	test("switching genre retires the old voices instead of cutting them", async () => {
		vi.useFakeTimers();
		try {
			const engine = await startEngine("nocturne");
			const gainsBefore = nodesOf(toneFakes.nodes, "Gain");
			const oldOut = gainsBefore[1];
			const oldVerb = gainsBefore[2];
			const gainsCountBefore = gainsBefore.length;
			await engine.setGenre("jazz");
			expect(pianoSampler.dispose).not.toHaveBeenCalled();
			expect(bassSampler.dispose).not.toHaveBeenCalled();
			expect(trumpetSampler.dispose).not.toHaveBeenCalled();
			// Old voices ring out: nothing disconnected synchronously.
			expect(pianoSampler.disconnect).not.toHaveBeenCalled();
			expect(nodesOf(toneFakes.nodes, "Gain").length).toBeGreaterThan(
				gainsCountBefore,
			);
			// Old buses fade fast; the live buses never ramp.
			expect(oldOut?.gain.rampTo).toHaveBeenCalledWith(0, SWITCH_FADE_SECONDS);
			expect(oldVerb?.gain.rampTo).toHaveBeenCalledWith(0, SWITCH_FADE_SECONDS);
			const liveGains = nodesOf(toneFakes.nodes, "Gain").slice(
				gainsCountBefore,
			);
			expect(liveGains.length).toBeGreaterThan(0);
			for (const node of liveGains) {
				expect(node.gain.rampTo).not.toHaveBeenCalled();
			}
			expect(gainsBefore[0]?.gain.rampTo).not.toHaveBeenCalled();
			// Live loop keeps playing with the new piece's tempo.
			expect(transportTempo()).toBeGreaterThanOrEqual(JAZZ_TEMPO_MIN);
			expect(transportTempo()).toBeLessThanOrEqual(JAZZ_TEMPO_MAX);
			expect(liveLoops()).toHaveLength(1);
			await vi.advanceTimersByTimeAsync(RETIRED_TAIL_MS);
			expect(pianoSampler.disconnect).toHaveBeenCalled();
			expect(pianoSampler.dispose).not.toHaveBeenCalled();
			expect(bassSampler.dispose).not.toHaveBeenCalled();
			expect(trumpetSampler.dispose).not.toHaveBeenCalled();
			expect(oldOut?.dispose).toHaveBeenCalled();
			expect(oldVerb?.dispose).toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	test("setGenre failure stops scheduling but keeps the BPM", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const engine = await startEngine("nocturne");
			const installedTempo = engine.getTempo();
			const oldLoop = loops()[0];
			samplerMocks.ensureSampler.mockRejectedValueOnce(new Error("offline"));
			await engine.setGenre("jazz");
			expect(error).toHaveBeenCalled();
			expect(oldLoop?.stop).toHaveBeenCalled();
			expect(oldLoop?.dispose).toHaveBeenCalled();
			expect(pianoSampler.dispose).not.toHaveBeenCalled();
			expect(transportTempo()).toBe(installedTempo);
		} finally {
			error.mockRestore();
		}
	});

	test("switching genre mid-preload starts the latest genre", async () => {
		const releaseLoad = deferSamplerLoads();
		const engine = new Engine();
		await engine.setGenre("sonatina");
		const pending = engine.start();
		// Let start resume past Tone.start so the switch below races the
		// pending preload rather than the stopped retune path.
		await Promise.resolve();
		await Promise.resolve();
		await engine.setGenre("techno");
		// The preload still gates the single pending start: nothing installed yet.
		expect(toneFakes.transport.start).not.toHaveBeenCalled();
		releaseLoad();
		await pending;
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
	});

	test("overlapping genre switches install only the latest request", async () => {
		const engine = await startEngine("sonatina");
		expect(transportTempo()).toBeGreaterThanOrEqual(SONATINA_TEMPO_MIN);
		expect(transportTempo()).toBeLessThanOrEqual(SONATINA_TEMPO_MAX);

		const releaseLoad = deferSamplerLoads();
		const jazzSwitch = engine.setGenre("jazz");
		// The old loop stops synchronously: instant switch, no overlap.
		expect(transportTempo()).toBeGreaterThanOrEqual(SONATINA_TEMPO_MIN);
		expect(transportTempo()).toBeLessThanOrEqual(SONATINA_TEMPO_MAX);
		expect(loops()).toHaveLength(1);
		expect(loops()[0]?.stop).toHaveBeenCalled();
		expect(loops()[0]?.dispose).toHaveBeenCalled();

		// Techno loads samplers, so its switch also gates.
		const technoSwitch = engine.setGenre("techno");
		releaseLoad();
		await technoSwitch;
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);

		await jazzSwitch;
		// The stale jazz commit aborted: its loop never started and the
		// techno install survived.
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(
			loops().filter((loop) => loop.dispose.mock.calls.length > 0),
		).toHaveLength(2);
		expect(
			loops().filter((loop) => loop.start.mock.calls.length === 0),
		).toHaveLength(1);
		expect(liveLoops()).toHaveLength(1);
	});

	test("switching while playing stops the old loop synchronously", async () => {
		const engine = await startEngine("sonatina");
		const oldLoop = loops()[0];
		expect(oldLoop?.dispose).not.toHaveBeenCalled();
		const switching = engine.setGenre("techno");
		// No awaiting: the old scheduling is already gone.
		expect(oldLoop?.stop).toHaveBeenCalled();
		expect(oldLoop?.dispose).toHaveBeenCalled();
		await switching;
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);
		expect(liveLoops()).toHaveLength(1);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		engine.stop();
	});

	test("rapid A-B-A installs only the latest genre without cutting it", async () => {
		vi.useFakeTimers();
		try {
			const engine = await startEngine("nocturne");
			const gainsBefore = nodesOf(toneFakes.nodes, "Gain");
			// Master plus out, verb, and one nocturne trim.
			expect(gainsBefore).toHaveLength(4);
			const firstTrim = gainsBefore[gainsBefore.length - 1];
			const firstOut = gainsBefore[1];
			const firstVerb = gainsBefore[2];

			await engine.setGenre("techno");
			expect(transportTempo()).toBeGreaterThanOrEqual(124);
			expect(transportTempo()).toBeLessThanOrEqual(136);
			await engine.setGenre("nocturne");
			expect(transportTempo()).toBe(engine.getTempo());
			expect(engine.getTempo()).toBeGreaterThanOrEqual(NOCTURNE_TEMPO_MIN);
			expect(engine.getTempo()).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX);

			const gains = nodesOf(toneFakes.nodes, "Gain");
			// Master plus retired nocturne (out, verb, trim) plus retired
			// techno (out, verb, trim) plus the new live nocturne (out, verb, trim).
			expect(gains).toHaveLength(10);
			const liveTrim = gains[gains.length - 1];
			const liveOut = gains[gains.length - 3];
			const liveVerb = gains[gains.length - 2];
			expect(liveTrim).not.toBe(firstTrim);

			// Retired buses fade; the live buses never ramp.
			expect(firstOut?.gain.rampTo).toHaveBeenCalledWith(
				0,
				SWITCH_FADE_SECONDS,
			);
			expect(firstVerb?.gain.rampTo).toHaveBeenCalledWith(
				0,
				SWITCH_FADE_SECONDS,
			);
			expect(liveOut?.gain.rampTo).not.toHaveBeenCalled();
			expect(liveVerb?.gain.rampTo).not.toHaveBeenCalled();

			// Firing the first generation's tail must not touch the live one.
			await vi.advanceTimersByTimeAsync(RETIRED_TAIL_MS);
			expect(firstTrim?.dispose).toHaveBeenCalledTimes(1);
			expect(pianoSampler.disconnect).toHaveBeenCalledWith(firstTrim);
			expect(pianoSampler.disconnect).not.toHaveBeenCalledWith(liveTrim);
			expect(liveTrim?.dispose).not.toHaveBeenCalled();
			expect(liveOut?.dispose).not.toHaveBeenCalled();
			expect(liveVerb?.dispose).not.toHaveBeenCalled();

			expect(liveLoops()).toHaveLength(1);
			expect(transportTempo()).toBe(engine.getTempo());
			engine.stop();
			vi.useRealTimers();
			// Flushing on stop disposes the live voices immediately.
			expect(liveTrim?.dispose).toHaveBeenCalled();
			expect(liveOut?.dispose).toHaveBeenCalled();
			expect(liveVerb?.dispose).toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	test("stopping mid-cycle leaves at most one slice prescheduled", async () => {
		const engine = await startEngine("techno");
		const tick = loopCallback();
		const rate = 60 / genreById("techno").bpm;
		// First slice only: everything scheduled sits inside one sixth-beat slice.
		tick(100);
		const times = nodesOf(toneFakes.nodes, "MembraneSynth").flatMap((node) =>
			node.triggerAttackRelease.mock.calls.map((call) => call[2] as number),
		);
		expect(times.length).toBeGreaterThan(0);
		const min = Math.min(...times);
		const max = Math.max(...times);
		expect(max - min).toBeLessThan(rate / SLICES_PER_BEAT);
		engine.stop();
		expect(toneFakes.transport.stop).toHaveBeenCalled();
	});

	test("techno chains pieces with composed tail and retuned BPM", async () => {
		const pieceA: Composition = {
			beats: 8,
			events: [
				{ kind: "kick", time: 0, velocity: 0.9 },
				{ kind: "kick", time: 1, velocity: 0.9 },
				{ kind: "kick", time: 2, velocity: 0.9 },
				{ kind: "kick", time: 3, velocity: 0.9 },
				{ kind: "hat", time: 0.5, velocity: 0.6 },
				{ kind: "hat", time: 1.5, velocity: 0.6 },
				{ kind: "hat", time: 2.5, velocity: 0.6 },
				{ kind: "hat", time: 3.5, velocity: 0.6 },
				{ kind: "clap", time: 1, velocity: 0.8 },
				{ kind: "clap", time: 3, velocity: 0.8 },
				{
					duration: 0.22,
					kind: "tone",
					midi: 40,
					time: 0,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 40,
					time: 1,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 40,
					time: 2,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 40,
					time: 3,
					velocity: 0.6,
					voice: "bass",
				},
			],
			tempo: 128,
		};
		const pieceB: Composition = {
			beats: 8,
			events: [
				{ kind: "kick", time: 0, velocity: 0.9 },
				{ kind: "kick", time: 1, velocity: 0.9 },
				{ kind: "kick", time: 2, velocity: 0.9 },
				{ kind: "kick", time: 3, velocity: 0.9 },
				{ kind: "hat", time: 0.5, velocity: 0.6 },
				{ kind: "hat", time: 1.5, velocity: 0.6 },
				{ kind: "hat", time: 2.5, velocity: 0.6 },
				{ kind: "hat", time: 3.5, velocity: 0.6 },
				{ kind: "clap", time: 1, velocity: 0.8 },
				{ kind: "clap", time: 3, velocity: 0.8 },
				{
					duration: 0.22,
					kind: "tone",
					midi: 43,
					time: 0,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 43,
					time: 1,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 43,
					time: 2,
					velocity: 0.6,
					voice: "bass",
				},
				{
					duration: 0.22,
					kind: "tone",
					midi: 43,
					time: 3,
					velocity: 0.6,
					voice: "bass",
				},
			],
			tempo: 132,
		};
		const originalForGenre = compositionsModule.compositionForGenre;
		let calls = 0;
		const spy = vi
			.spyOn(compositionsModule, "compositionForGenre")
			.mockImplementation((id: GenreId) => {
				if (id !== "techno") {
					return originalForGenre(id);
				}
				calls += 1;
				return calls <= 1 ? pieceA : pieceB;
			});
		try {
			const engine = new Engine();
			await engine.setGenre("techno");
			await engine.start();
			expect(transportTempo()).toBe(128);
			const tick = loopCallback();
			const spbA = 60 / 128;
			const time = tickPiece(tick, pieceA.beats, spbA, 100);
			// Boundary composes lazily and retunes the transport.
			expect(transportTempo()).toBe(132);
			const spbB = 60 / 132;
			tickPiece(tick, pieceB.beats, spbB, time);
			const kicks = nodesOf(toneFakes.nodes, "MembraneSynth").flatMap((node) =>
				node.triggerAttackRelease.mock.calls.map((call) => call[2] as number),
			);
			expect(kicks).toHaveLength(8);
			const bassNotes = nodesOf(toneFakes.nodes, "MonoSynth").flatMap((node) =>
				node.triggerAttackRelease.mock.calls.map((call) => call[0] as string),
			);
			expect(bassNotes.filter((note) => note === "note-40")).toHaveLength(4);
			expect(bassNotes.filter((note) => note === "note-43")).toHaveLength(4);
			for (const kind of MONO_KINDS) {
				for (const times of scheduledTimes(toneFakes.nodes, kind)) {
					expect(times).toEqual([...times].sort((a, b) => a - b));
				}
			}
			engine.stop();
		} finally {
			spy.mockRestore();
		}
	});

	test("stopping during a genre load discards the pending rebuild", async () => {
		const engine = await startEngine("sonatina");
		const releaseLoad = deferSamplerLoads();
		const pending = engine.setGenre("jazz");
		engine.stop();
		expect(toneFakes.transport.stop).toHaveBeenCalled();

		releaseLoad();
		await pending;
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(transportTempo()).toBeGreaterThanOrEqual(SONATINA_TEMPO_MIN);
		expect(transportTempo()).toBeLessThanOrEqual(SONATINA_TEMPO_MAX);
		expect(loops()).toHaveLength(2);
		expect(liveLoops()).toHaveLength(0);
	});

	test("overlapping starts install only the latest genre", async () => {
		const engine = new Engine();
		await engine.setGenre("sonatina");
		const first = engine.start();
		// Landing before start resumes retunes the pending start instead
		// of racing it, so both starts build the latest genre.
		await engine.setGenre("techno");
		const second = engine.start();
		await second;
		await first;
		expect(transportTempo()).toBeGreaterThanOrEqual(124);
		expect(transportTempo()).toBeLessThanOrEqual(136);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(loops()).toHaveLength(2);
		// Async techno builds mean the stale start never installs: one loop
		// starts, the other is disposed without starting.
		expect(
			loops().filter((loop) => loop.start.mock.calls.length === 1),
		).toHaveLength(1);
		expect(
			loops().filter((loop) => loop.dispose.mock.calls.length === 0),
		).toHaveLength(1);
	});

	test("jazz chains pieces end to end without gaps", async () => {
		const first = chainingPiece(120, 36);
		const second = chainingPiece(140, 38);
		const third = chainingPiece(132, 36);
		compositionMocks.queue.push(first, second, third);
		const engine = await startEngine("jazz");
		expect(toneFakes.transport.bpm.value).toBe(first.tempo);
		const tick = loopCallback();
		const start = 100;
		const spbA = 60 / first.tempo;
		tickPiece(tick, first.beats, spbA, start);
		expect(toneFakes.transport.bpm.value).toBe(second.tempo);
		const secondStart = start + first.beats * spbA;
		const spbB = 60 / second.tempo;
		const secondSlices = Math.round(second.beats * SLICES_PER_BEAT);
		for (let slice = 0; slice < secondSlices - 1; slice += 1) {
			tick(sliceTime(secondStart, spbB, slice));
		}
		expect(toneFakes.transport.bpm.value).toBe(second.tempo);
		tick(sliceTime(secondStart, spbB, secondSlices - 1));
		expect(toneFakes.transport.bpm.value).toBe(third.tempo);
		const bassTimes = bassSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
		const firstBass = first.events.filter(
			(event) => event.kind === "tone" && event.voice === "bass",
		).length;
		const secondBass = second.events.filter(
			(event) => event.kind === "tone" && event.voice === "bass",
		).length;
		expect(bassTimes).toHaveLength(firstBass + secondBass);
		expect(bassTimes).toContain(secondStart);
		expect(bassTimes).toEqual([...bassTimes].sort((a, b) => a - b));
		const trumpetTimes = trumpetSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
		expect(trumpetTimes).toEqual([...trumpetTimes].sort((a, b) => a - b));
		const pianoTimes = pianoSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
		const firstLead = first.events.filter(
			(event) => event.kind === "tone" && event.voice === "lead",
		).length;
		const secondLead = second.events.filter(
			(event) => event.kind === "tone" && event.voice === "lead",
		).length;
		expect(pianoTimes).toHaveLength(firstLead + secondLead);
		expect(pianoTimes).toEqual([...pianoTimes].sort((a, b) => a - b));
		const firstTrumpet = first.events.filter(
			(event) => event.kind === "tone" && event.voice === "trumpet",
		).length;
		const secondTrumpet = second.events.filter(
			(event) => event.kind === "tone" && event.voice === "trumpet",
		).length;
		expect(trumpetTimes).toHaveLength(firstTrumpet + secondTrumpet);
		for (const kind of MONO_KINDS) {
			for (const times of scheduledTimes(toneFakes.nodes, kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		const kickCalls = nodesOf(toneFakes.nodes, "MembraneSynth").flatMap(
			(node) => node.triggerAttackRelease.mock.calls,
		);
		const firstKicks = first.events.filter(
			(event) => event.kind === "kick",
		).length;
		const secondKicks = second.events.filter(
			(event) => event.kind === "kick",
		).length;
		expect(kickCalls).toHaveLength(firstKicks + secondKicks);
		const hatCalls = nodesOf(toneFakes.nodes, "NoiseSynth").flatMap(
			(node) => node.triggerAttackRelease.mock.calls,
		);
		const firstHats = first.events.filter(
			(event) => event.kind === "hat",
		).length;
		const secondHats = second.events.filter(
			(event) => event.kind === "hat",
		).length;
		const firstClaps = first.events.filter(
			(event) => event.kind === "clap",
		).length;
		const secondClaps = second.events.filter(
			(event) => event.kind === "clap",
		).length;
		expect(hatCalls).toHaveLength(
			firstHats + secondHats + firstClaps + secondClaps,
		);
		engine.stop();
	});
});

describe("pop chaining", () => {
	test("chains pieces end to end with retuned tempo", async () => {
		const first = popFixture(8, 100);
		const second = popFixture(12, 120);
		const third = popFixture(8, 96);
		compositionMocks.queue.push(first, second, third);
		const engine = await startEngine("pop");
		expect(toneFakes.transport.bpm.value).toBe(100);
		// The lookahead piece is composed up front; the third waits for the
		// second piece's tail.
		expect(compositionMocks.queue).toHaveLength(1);
		expect(loopIntervals().slice(-1)).toEqual(["16t"]);
		const tick = loopCallback();
		const start = 100;
		const spbFirst = 60 / 100;
		tickPiece(tick, first.beats, spbFirst, start);
		// Swapped exactly on the boundary with the new piece's tempo.
		expect(toneFakes.transport.bpm.value).toBe(120);
		expect(compositionMocks.queue).toHaveLength(1);
		const boundary = start + first.beats * spbFirst;
		const before = allScheduledTimes();
		expect(before).toHaveLength(first.events.length);
		const latestFirst = Math.max(
			...first.events.map((event) => start + event.time * spbFirst),
		);
		expect(latestFirst).toBeLessThan(boundary);
		const spbSecond = 60 / 120;
		const afterTen = tickPiece(tick, 10, spbSecond, boundary);
		// The third piece is composed at the two-beat tail while the
		// transport still runs at the second tempo.
		expect(compositionMocks.queue).toHaveLength(0);
		expect(toneFakes.transport.bpm.value).toBe(120);
		tickPiece(tick, second.beats - 10, spbSecond, afterTen);
		expect(toneFakes.transport.bpm.value).toBe(96);
		const thirdStart = boundary + second.beats * spbSecond;
		tick(thirdStart);
		// Every event of the first two pieces scheduled exactly once, the
		// third just started, and mono voices never ran backwards.
		expect(allScheduledTimes()).toHaveLength(
			first.events.length +
				second.events.length +
				third.events.filter((event) => event.time < 1 / SLICES_PER_BEAT).length,
		);
		const bassTimes = celloSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
		expect(bassTimes).toEqual([...bassTimes].sort((a, b) => a - b));
		expect(bassTimes).toContain(boundary);
		expect(bassTimes).toContain(thirdStart);
		const kickCalls = nodesOf(toneFakes.nodes, "MembraneSynth").flatMap(
			(node) => node.triggerAttackRelease.mock.calls,
		);
		const kickCount = (piece: Composition, until: number) =>
			piece.events.filter(
				(event) => event.kind === "kick" && event.time < until,
			).length;
		expect(kickCalls).toHaveLength(
			kickCount(first, first.beats) +
				kickCount(second, second.beats) +
				kickCount(third, 1 / SLICES_PER_BEAT),
		);
		for (const kind of MONO_KINDS) {
			for (const times of scheduledTimes(toneFakes.nodes, kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		expect(liveLoops()).toHaveLength(1);
		engine.stop();
	});
});

describe("ambient chaining", () => {
	function ambientTriggerCount(): number {
		const samplerCalls =
			pianoSampler.triggerAttackRelease.mock.calls.length +
			celloSampler.triggerAttackRelease.mock.calls.length +
			violinSampler.triggerAttackRelease.mock.calls.length;
		const washCalls = nodesOf(toneFakes.nodes, "PolySynth").reduce(
			(total, node) => total + node.triggerAttackRelease.mock.calls.length,
			0,
		);
		return samplerCalls + washCalls;
	}

	test("chains pieces with exact once-only coverage and silent breaths", async () => {
		const first = composeAmbientPiece(123);
		const second = composeAmbientPiece(456);
		const third = composeAmbientPiece(789);
		expect(second.events).not.toEqual(first.events);
		compositionMocks.queue.push(first, second, third);
		const engine = await startEngine("ambient");
		expect(toneFakes.transport.bpm.value).toBe(first.tempo);
		const tick = loopCallback();
		const spbA = 60 / first.tempo;
		const start = 100;
		const counts: number[] = [];
		for (
			let slice = 0;
			slice < Math.round(first.beats * SLICES_PER_BEAT);
			slice += 1
		) {
			tick(sliceTime(start, spbA, slice));
			counts.push(ambientTriggerCount());
		}
		for (
			let slice = 0;
			slice < Math.round(first.beats * SLICES_PER_BEAT);
			slice += 1
		) {
			const expected = first.events.filter(
				(event) =>
					event.time >= slice / SLICES_PER_BEAT &&
					event.time < (slice + 1) / SLICES_PER_BEAT,
			).length;
			const seen =
				(counts[slice] as number) -
				(slice === 0 ? 0 : (counts[slice - 1] as number));
			// Breath slices schedule nothing; every other slice schedules
			// exactly its events, so the full piece plays once across the
			// boundary.
			expect(seen).toBe(expected);
		}
		// The boundary swapped to the pre-composed piece with its own tempo.
		expect(toneFakes.transport.bpm.value).toBe(second.tempo);
		const secondStart = start + first.beats * spbA;
		const spbB = 60 / second.tempo;
		const beforeSecond = ambientTriggerCount();
		tickPiece(tick, second.beats, spbB, secondStart);
		expect(ambientTriggerCount() - beforeSecond).toBe(second.events.length);
		expect(toneFakes.transport.bpm.value).toBe(third.tempo);
		expect(liveLoops()).toHaveLength(1);
		expect(loopIntervals()).toEqual(["16t"]);
		engine.stop();
	});

	test("keeps a single musical-time loop while pieces turn over", async () => {
		const first = composeAmbientPiece(7);
		const second = composeAmbientPiece(8);
		compositionMocks.queue.push(first, second);
		const engine = await startEngine("ambient");
		const tick = loopCallback();
		const bpms = new Set<number>();
		let time = 200;
		for (let i = 0; i < 300; i += 1) {
			tick(time);
			time += 1;
			bpms.add(toneFakes.transport.bpm.value);
		}
		expect(liveLoops()).toHaveLength(1);
		expect(loopIntervals()).toEqual(["16t"]);
		expect(bpms.has(first.tempo)).toBe(true);
		expect(bpms.has(second.tempo)).toBe(true);
		expect(bpms.size).toBeGreaterThanOrEqual(2);
		engine.stop();
	});
});

describe("ordered scheduling", () => {
	const spb = 60 / 128;

	test("dispatches every genre in non-decreasing time per voice", () => {
		for (const genre of genres) {
			const composition = compositionForGenre(genre.id);
			const rate = 60 / composition.tempo;
			const seen = recordDispatch(composition.events, 10, rate);
			expect(seen).toHaveLength(composition.events.length);
			expectDispatchedInOrder(seen);
		}
	});

	test("techno stabs wrapping around the loop dispatch in time order", () => {
		const events: MusicEvent[] = [
			{
				duration: 0.2,
				kind: "tone",
				midi: 74,
				time: 14 * 0.25,
				velocity: 0.5,
				voice: "lead",
			},
			{
				duration: 0.2,
				kind: "tone",
				midi: 76,
				time: 3 * 0.25,
				velocity: 0.5,
				voice: "lead",
			},
		];
		const seen = recordDispatch(events);
		expect(seen.map((entry) => entry.time)).toEqual([
			100 + 3 * 0.25 * spb,
			100 + 14 * 0.25 * spb,
		]);
	});

	test("slices cover a full cycle exactly once", () => {
		for (const genre of genres) {
			const composition = compositionForGenre(genre.id);
			const rate = 60 / composition.tempo;
			const full = recordDispatch(composition.events, 10, rate);
			const sliced: { event: MusicEvent; time: number }[] = [];
			for (
				let slice = 0;
				slice < Math.round(composition.beats * SLICES_PER_BEAT);
				slice += 1
			) {
				const sliceEvents = composition.events.filter(
					(event) =>
						event.time >= slice / SLICES_PER_BEAT &&
						event.time < (slice + 1) / SLICES_PER_BEAT,
				);
				sliced.push(...recordDispatch(sliceEvents, 10, rate));
			}
			expect(sliced).toEqual(full);
			expect(sliced).toHaveLength(composition.events.length);
			expectDispatchedInOrder(sliced);
		}
	});

	test("loop ticks reach every monophonic voice in non-decreasing time", async () => {
		for (const genre of genres) {
			toneFakes.nodes.length = 0;
			const engine = new Engine();
			await engine.setGenre(genre.id);
			await engine.start();
			const tick = loopCallback();
			// Musical intervals run at the live transport tempo, so advance
			// fake time by whatever the tick just retuned to; a fixed nominal
			// step would drift against in-piece tempo curves and fake an order
			// violation the real transport never schedules.
			let time = 100;
			for (let slice = 0; slice < 200 * SLICES_PER_BEAT; slice += 1) {
				tick(time);
				time += 60 / toneFakes.transport.bpm.value / SLICES_PER_BEAT;
			}
			for (const kind of MONO_KINDS) {
				for (const times of scheduledTimes(toneFakes.nodes, kind)) {
					expect(times).toEqual([...times].sort((a, b) => a - b));
				}
			}
			engine.stop();
		}
	});
});

describe("endless sonatina", () => {
	function sonatinaCounts(composition: { events: MusicEvent[] }): {
		bass: number;
		lead: number;
	} {
		return {
			bass: composition.events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			).length,
			lead: composition.events.filter(
				(event) => event.kind === "tone" && event.voice === "lead",
			).length,
		};
	}

	function samplerTimes(sampler: FakeSampler): number[] {
		return sampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
	}

	test("chains fresh pieces across boundaries without restarting", async () => {
		const first = composeSonatina(0);
		const second = composeSonatina(1);
		expect(second.events).not.toEqual(first.events);
		const originalForGenre = compositionsModule.compositionForGenre;
		let calls = 0;
		const spy = vi
			.spyOn(compositionsModule, "compositionForGenre")
			.mockImplementation((id: GenreId) => {
				if (id !== "sonatina") {
					return originalForGenre(id);
				}
				calls += 1;
				return calls <= 1 ? first : second;
			});
		try {
			const engine = await startEngine("sonatina");
			expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
			const tick = loopCallback();

			let time = 1000;
			const pianoBefore = pianoSampler.triggerAttackRelease.mock.calls.length;
			const violinBefore = violinSampler.triggerAttackRelease.mock.calls.length;
			time = tickPiece(tick, first.beats, 60 / first.tempo, time);
			const firstCounts = sonatinaCounts(first);
			expect(
				pianoSampler.triggerAttackRelease.mock.calls.length - pianoBefore,
			).toBe(firstCounts.bass);
			expect(
				violinSampler.triggerAttackRelease.mock.calls.length - violinBefore,
			).toBe(firstCounts.lead);

			const pianoMid = pianoSampler.triggerAttackRelease.mock.calls.length;
			const violinMid = violinSampler.triggerAttackRelease.mock.calls.length;
			time = tickPiece(tick, second.beats, 60 / second.tempo, time);
			const secondCounts = sonatinaCounts(second);
			expect(
				pianoSampler.triggerAttackRelease.mock.calls.length - pianoMid,
			).toBe(secondCounts.bass);
			expect(
				violinSampler.triggerAttackRelease.mock.calls.length - violinMid,
			).toBe(secondCounts.lead);

			expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
			expect(liveLoops()).toHaveLength(1);
			expect(time).toBeGreaterThan(1000);
			engine.stop();
		} finally {
			spy.mockRestore();
		}
	});

	test("keeps dispatch times non-decreasing across the seam", async () => {
		const first = composeSonatina(0);
		const second = composeSonatina(1);
		const originalForGenre = compositionsModule.compositionForGenre;
		let calls = 0;
		const spy = vi
			.spyOn(compositionsModule, "compositionForGenre")
			.mockImplementation((id: GenreId) => {
				if (id !== "sonatina") {
					return originalForGenre(id);
				}
				calls += 1;
				return calls <= 1 ? first : second;
			});
		try {
			const engine = await startEngine("sonatina");
			const tick = loopCallback();
			let time = 1000;
			time = tickPiece(tick, first.beats, 60 / first.tempo, time);
			time = tickPiece(tick, second.beats, 60 / second.tempo, time);
			expect(time).toBeGreaterThan(1000);
			for (const times of [
				samplerTimes(pianoSampler),
				samplerTimes(violinSampler),
			]) {
				expect(times.length).toBeGreaterThan(0);
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
			engine.stop();
		} finally {
			spy.mockRestore();
		}
	});
});

describe("tempo map playback", () => {
	function leadAt(time: number): MusicEvent {
		return {
			duration: 0.9,
			kind: "tone",
			midi: 76,
			time,
			velocity: 0.6,
			voice: "lead",
		};
	}

	function violinTimes(): number[] {
		return violinSampler.triggerAttackRelease.mock.calls.map(
			(call) => call[2] as number,
		);
	}

	test("constant-tempo piece keeps one BPM and slice-aligned timings", async () => {
		const first: Composition = {
			beats: 4,
			events: [leadAt(0.5), leadAt(1.5), leadAt(2.5), leadAt(3.5)],
			tempo: 100,
		};
		const second: Composition = {
			beats: 4,
			events: [leadAt(0.5)],
			tempo: 110,
		};
		compositionMocks.queue.push(first, second);
		const engine = await startEngine("sonatina");
		expect(transportTempo()).toBe(100);
		expect(engine.getTempo()).toBe(100);
		const tick = loopCallback();
		const spb = 60 / 100;
		const start = 1000;
		const slices = Math.round(4 * SLICES_PER_BEAT);
		for (let slice = 0; slice < slices; slice += 1) {
			tick(sliceTime(start, spb, slice));
			if (slice < slices - 1) {
				expect(transportTempo()).toBe(100);
			}
		}
		expect(transportTempo()).toBe(110);
		expect(engine.getTempo()).toBe(100);
		const constantTimes = violinTimes();
		expect(constantTimes).toHaveLength(4);
		for (const [index, expected] of [
			start + 0.5 * spb,
			start + 1.5 * spb,
			start + 2.5 * spb,
			start + 3.5 * spb,
		].entries()) {
			expect(constantTimes[index]).toBeCloseTo(expected, 10);
		}
		engine.stop();
	});

	test("mapped piece retunes per slice and spaces offsets by slice spb", async () => {
		const first: Composition = {
			beats: 4,
			events: [leadAt(0.5), leadAt(1.5), leadAt(2.5), leadAt(3.5)],
			tempo: 120,
			tempoMap: [
				{ beat: 0, tempo: 120 },
				{ beat: 2, tempo: 60 },
			],
		};
		const second: Composition = {
			beats: 4,
			events: [leadAt(0.5)],
			tempo: 100,
		};
		compositionMocks.queue.push(first, second);
		const engine = await startEngine("sonatina");
		expect(engine.getTempo()).toBe(120);
		const tick = loopCallback();
		// Linear 120 -> 60 ramp over beats 0 -> 2, sampled at sixth-beat
		// slice starts: 120 - 5 * slice for the ramp, then flat 60.
		const tempoAtSlice = (slice: number): number =>
			slice <= 12 ? 120 - 5 * slice : 60;
		const t0 = 2000;
		let time = t0;
		const sliceTimes: number[] = [];
		const totalSlices = Math.round(4 * SLICES_PER_BEAT);
		for (let slice = 0; slice < totalSlices; slice += 1) {
			sliceTimes.push(time);
			tick(time);
			if (slice < totalSlices - 1) {
				expect(transportTempo()).toBeCloseTo(tempoAtSlice(slice), 10);
			}
			time += 60 / tempoAtSlice(slice) / SLICES_PER_BEAT;
		}
		expect(engine.getTempo()).toBe(120);
		expect(transportTempo()).toBe(100);
		const times = violinTimes();
		expect(times).toHaveLength(4);
		for (const [index, beat] of [0.5, 1.5, 2.5, 3.5].entries()) {
			const slice = Math.round(beat * SLICES_PER_BEAT);
			expect(times[index]).toBeCloseTo(sliceTimes[slice] as number, 10);
		}
		engine.stop();
	});
});
