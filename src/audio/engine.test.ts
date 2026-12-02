import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { compositionForGenre, type MusicEvent } from "./compositions";
import {
	Engine,
	RETIRED_TAIL_MS,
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
import type { SampleInstrument } from "./samples";
import { composeSonatina, SONATINA_DEFAULT_SEED } from "./sonatina/compose";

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
		expect(loopIntervals()).toEqual(["4n"]);
		await engine.setGenre("techno");
		// One-beat slices for every genre despite 58 BPM -> 128 BPM.
		expect(loopIntervals()).toEqual(["4n", "4n"]);
		await engine.setGenre("sonatina");
		await engine.setGenre("jazz");
		expect(loopIntervals()).toEqual(["4n", "4n", "4n", "4n"]);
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
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);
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
			// Live loop keeps playing with the new tempo.
			expect(toneFakes.transport.bpm.value).toBe(
				compositionForGenre("jazz").tempo,
			);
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
			expect(toneFakes.transport.bpm.value).toBe(installedTempo);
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
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
	});

	test("overlapping genre switches install only the latest request", async () => {
		const engine = await startEngine("sonatina");
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("sonatina").tempo,
		);

		const releaseLoad = deferSamplerLoads();
		const jazzSwitch = engine.setGenre("jazz");
		// The old loop stops synchronously: instant switch, no overlap.
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("sonatina").tempo,
		);
		expect(loops()).toHaveLength(1);
		expect(loops()[0]?.stop).toHaveBeenCalled();
		expect(loops()[0]?.dispose).toHaveBeenCalled();

		await engine.setGenre("techno");
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);

		releaseLoad();
		await jazzSwitch;
		// The stale jazz commit aborted: its loop never started and the
		// techno install survived.
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);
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
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);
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
			expect(toneFakes.transport.bpm.value).toBe(
				compositionForGenre("techno").tempo,
			);
			await engine.setGenre("nocturne");
			expect(toneFakes.transport.bpm.value).toBe(engine.getTempo());
			expect(engine.getTempo()).toBeGreaterThanOrEqual(40);
			expect(engine.getTempo()).toBeLessThanOrEqual(72);

			const gains = nodesOf(toneFakes.nodes, "Gain");
			// Master plus retired nocturne (out, verb, trim) plus retired
			// techno (out, verb) plus the new live nocturne (out, verb, trim).
			expect(gains).toHaveLength(9);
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
			expect(toneFakes.transport.bpm.value).toBe(engine.getTempo());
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
		const rate = 60 / compositionForGenre("techno").tempo;
		// First slice only: everything scheduled sits inside one beat.
		tick(100);
		const times = nodesOf(toneFakes.nodes, "MembraneSynth").flatMap((node) =>
			node.triggerAttackRelease.mock.calls.map((call) => call[2] as number),
		);
		expect(times.length).toBeGreaterThan(0);
		const min = Math.min(...times);
		const max = Math.max(...times);
		expect(max - min).toBeLessThan(rate);
		engine.stop();
		expect(toneFakes.transport.stop).toHaveBeenCalled();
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
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("sonatina").tempo,
		);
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
		expect(toneFakes.transport.bpm.value).toBe(
			compositionForGenre("techno").tempo,
		);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(loops()).toHaveLength(2);
		for (const loop of loops()) {
			expect(loop.start).toHaveBeenCalledTimes(1);
		}
		expect(
			loops().filter((loop) => loop.dispose.mock.calls.length === 0),
		).toHaveLength(1);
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

	test("one-beat slices cover a full cycle exactly once", () => {
		for (const genre of genres) {
			const composition = compositionForGenre(genre.id);
			const rate = 60 / composition.tempo;
			const full = recordDispatch(composition.events, 10, rate);
			const sliced: { event: MusicEvent; time: number }[] = [];
			for (let slice = 0; slice < composition.beats; slice += 1) {
				const sliceEvents = composition.events.filter(
					(event) => event.time >= slice && event.time < slice + 1,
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
			const rate = 60 / engine.getTempo();
			// Tick enough slices to cover several loops of any piece length;
			// mono order must hold regardless of where the wrap lands.
			let time = 100;
			for (let slice = 0; slice < 200; slice += 1) {
				tick(time);
				time += rate;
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

	function tickPiece(
		tick: (time: number) => void,
		beats: number,
		rate: number,
		time: number,
	): number {
		for (let slice = 0; slice < beats; slice += 1) {
			tick(time + slice * rate);
		}
		return time + beats * rate;
	}

	test("chains fresh pieces across boundaries without restarting", async () => {
		const engine = await startEngine("sonatina");
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		const tick = loopCallback();
		const rate = 60 / genreById("sonatina").bpm;
		const first = composeSonatina(SONATINA_DEFAULT_SEED);
		const second = composeSonatina(SONATINA_DEFAULT_SEED + 1);
		expect(second.events).not.toEqual(first.events);

		let time = 1000;
		const pianoBefore = pianoSampler.triggerAttackRelease.mock.calls.length;
		const violinBefore = violinSampler.triggerAttackRelease.mock.calls.length;
		time = tickPiece(tick, first.beats, rate, time);
		const firstCounts = sonatinaCounts(first);
		expect(
			pianoSampler.triggerAttackRelease.mock.calls.length - pianoBefore,
		).toBe(firstCounts.bass);
		expect(
			violinSampler.triggerAttackRelease.mock.calls.length - violinBefore,
		).toBe(firstCounts.lead);

		const pianoMid = pianoSampler.triggerAttackRelease.mock.calls.length;
		const violinMid = violinSampler.triggerAttackRelease.mock.calls.length;
		time = tickPiece(tick, second.beats, rate, time);
		const secondCounts = sonatinaCounts(second);
		expect(pianoSampler.triggerAttackRelease.mock.calls.length - pianoMid).toBe(
			secondCounts.bass,
		);
		expect(
			violinSampler.triggerAttackRelease.mock.calls.length - violinMid,
		).toBe(secondCounts.lead);

		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(liveLoops()).toHaveLength(1);
		expect(time).toBeGreaterThan(1000);
		engine.stop();
	});

	test("keeps dispatch times non-decreasing across the seam", async () => {
		const engine = await startEngine("sonatina");
		const tick = loopCallback();
		const rate = 60 / genreById("sonatina").bpm;
		const first = composeSonatina(SONATINA_DEFAULT_SEED);
		const second = composeSonatina(SONATINA_DEFAULT_SEED + 1);
		let time = 1000;
		time = tickPiece(tick, first.beats, rate, time);
		time = tickPiece(tick, second.beats, rate, time);
		expect(time).toBeGreaterThan(1000);
		for (const times of [
			samplerTimes(pianoSampler),
			samplerTimes(violinSampler),
		]) {
			expect(times.length).toBeGreaterThan(0);
			expect(times).toEqual([...times].sort((a, b) => a - b));
		}
		engine.stop();
	});
});
