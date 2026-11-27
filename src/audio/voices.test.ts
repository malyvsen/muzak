import type * as Tone from "tone";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import {
	compositionForGenre,
	type MusicEvent,
	type Voice,
} from "./compositions";
import { dispatchEvents } from "./engine";
import {
	buildAmbient,
	buildJazz,
	buildPiano,
	buildPop,
	buildSonatina,
	buildTechno,
} from "./voices";

interface FakeNode {
	connect: Mock;
	disconnect: Mock;
	dispose: Mock;
	fan: Mock;
	gain: { rampTo: Mock; value: number };
	start: Mock;
	stop: Mock;
	triggerAttackRelease: Mock;
}

const toneFakes = vi.hoisted(() => ({
	monoKinds: new Set(["MonoSynth", "MembraneSynth", "NoiseSynth"]),
	nodes: [] as { args: unknown[]; instance: FakeNode; kind: string }[],
}));

vi.mock("tone", async (importOriginal) => {
	const actual = await importOriginal<typeof import("tone")>();
	const node = (kind: string) => {
		return class {
			readonly connect = vi.fn();
			readonly disconnect = vi.fn();
			readonly dispose = vi.fn();
			readonly fan = vi.fn();
			readonly start = vi.fn();
			readonly stop = vi.fn();
			lastTime = -Infinity;
			readonly triggerAttackRelease = vi.fn((...args: unknown[]) => {
				if (toneFakes.monoKinds.has(kind)) {
					// NoiseSynth omits duration: (note, time, velocity).
					const timeIndex = kind === "NoiseSynth" ? 1 : 2;
					const time = args[timeIndex];
					if (typeof time === "number") {
						if (!(time > this.lastTime)) {
							throw new Error(
								`Start time must be strictly greater than previous start time (${String(time)} <= ${String(this.lastTime)})`,
							);
						}
						this.lastTime = time;
					}
				}
			});
			gain = { rampTo: vi.fn(), value: 1 };
			constructor(...args: unknown[]) {
				if (kind === "Gain" && typeof args[0] === "number") {
					this.gain.value = args[0];
				}
				toneFakes.nodes.push({ args, instance: this, kind });
			}
		};
	};
	return {
		...actual,
		Filter: node("Filter"),
		Gain: node("Gain"),
		MembraneSynth: node("MembraneSynth"),
		MonoSynth: node("MonoSynth"),
		NoiseSynth: node("NoiseSynth"),
		PolySynth: node("PolySynth"),
		Synth: node("Synth"),
		Frequency: (...args: unknown[]) => ({
			toNote: () => `note-${String(args[0])}`,
		}),
		dbToGain: (db: number) => 10 ** (db / 20),
		gainToDb: (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain)),
		getDestination: () => ({}),
	};
});

interface FakeSampler {
	connect: Mock;
	disconnect: Mock;
	dispose: Mock;
	triggerAttackRelease: Mock;
}

function makeSampler(): FakeSampler {
	return {
		connect: vi.fn(),
		disconnect: vi.fn(),
		dispose: vi.fn(),
		triggerAttackRelease: vi.fn(),
	};
}

let bassSampler: FakeSampler;
let celloSampler: FakeSampler;
let pianoSampler: FakeSampler;
let trumpetSampler: FakeSampler;
let violinSampler: FakeSampler;

function toneEvent(midi: number, voice: Voice): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time: 0, velocity: 0.6, voice };
}

function toSampler(fake: FakeSampler): Tone.Sampler {
	return fake as unknown as Tone.Sampler;
}

beforeEach(() => {
	vi.clearAllMocks();
	toneFakes.nodes.length = 0;
	bassSampler = makeSampler();
	celloSampler = makeSampler();
	pianoSampler = makeSampler();
	trumpetSampler = makeSampler();
	violinSampler = makeSampler();
});

function nodesOf(kind: string): FakeNode[] {
	return toneFakes.nodes
		.filter((node) => node.kind === kind)
		.map((node) => node.instance);
}

// Per-node trigger times in dispatch order; NoiseSynth omits duration.
function scheduledTimes(kind: string): number[][] {
	const timeIndex = kind === "NoiseSynth" ? 1 : 2;
	return nodesOf(kind).map((node) =>
		node.triggerAttackRelease.mock.calls.map(
			(call) => call[timeIndex] as number,
		),
	);
}

describe("voice builders", () => {
	const spb = 0.5;
	const out = {} as Tone.Gain;
	const verb = {} as Tone.Gain;
	const ctx = { out, spb, verb };

	test("piano lead plays through the piano sampler", () => {
		const voices = buildPiano(ctx, toSampler(pianoSampler));
		voices.trigger(toneEvent(60, "lead"), 12.5);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-60",
			0.45 * spb,
			12.5,
			0.6,
		);
		voices.trigger({ kind: "hat", time: 1, velocity: 0.6 }, 2);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		voices.dispose();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(pianoSampler.disconnect).toHaveBeenCalledWith(trims[0]);
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("piano voices play both registers through the shared sampler", () => {
		const voices = buildPiano(ctx, toSampler(pianoSampler));
		voices.trigger(toneEvent(60, "lead"), 12.5);
		voices.trigger(toneEvent(48, "bass"), 12.5);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(2);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		voices.dispose();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(pianoSampler.disconnect).toHaveBeenCalledWith(trims[0]);
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
	});

	test("each piano generation owns a distinct trim", () => {
		const first = buildPiano(ctx, toSampler(pianoSampler));
		const second = buildPiano(ctx, toSampler(pianoSampler));
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(2);
		expect(trims[0]).not.toBe(trims[1]);
		const firstTrim = trims[0];
		const secondTrim = trims[1];
		first.dispose();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(pianoSampler.disconnect).toHaveBeenCalledWith(firstTrim);
		expect(firstTrim?.dispose).toHaveBeenCalledTimes(1);
		expect(secondTrim?.dispose).not.toHaveBeenCalled();
		// The live generation stays connected through its own trim.
		expect(pianoSampler.connect).toHaveBeenCalledWith(secondTrim);
		second.dispose();
		expect(pianoSampler.disconnect).toHaveBeenCalledWith(secondTrim);
		expect(secondTrim?.dispose).toHaveBeenCalledTimes(1);
	});

	test("piano trim runs at unity gain", () => {
		buildPiano(ctx, toSampler(pianoSampler));
		const trims = nodesOf("Gain").map((node) => node.gain.value);
		expect(trims).toContainEqual(expect.closeTo(1, 5));
	});

	test("sonatina bass and lead reach piano and violin", () => {
		const voices = buildSonatina(ctx, {
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		voices.trigger(toneEvent(48, "bass"), 4);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-48",
			0.45 * spb,
			4,
			0.6,
		);
		expect(violinSampler.triggerAttackRelease).not.toHaveBeenCalled();
		voices.trigger(toneEvent(72, "lead"), 4.5);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-72",
			0.45 * spb,
			4.5,
			0.6,
		);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		voices.trigger({ kind: "hat", time: 1, velocity: 0.6 }, 2);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		voices.dispose();
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
		expect(violinSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(violinSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("sonatina accompaniment plays 5 dB under the violin lead", () => {
		buildSonatina(ctx, {
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		const trims = nodesOf("Gain").map((node) => node.gain.value);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-5 / 20), 5));
	});

	test("jazz bass, comp, and horn each reach their own sampler", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		voices.trigger(
			{
				duration: 0.9,
				kind: "tone",
				midi: 36,
				time: 0,
				velocity: 0.6,
				voice: "bass",
			},
			4,
		);
		expect(bassSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-36",
			0.9 * spb,
			4,
			0.6,
		);
		expect(pianoSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(trumpetSampler.triggerAttackRelease).not.toHaveBeenCalled();
		voices.trigger(toneEvent(83, "lead"), 4.5);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-83",
			0.45 * spb,
			4.5,
			0.6,
		);
		voices.trigger(
			{
				duration: 0.5,
				kind: "tone",
				midi: 72,
				time: 4.5,
				velocity: 0.6,
				voice: "trumpet",
			},
			4.5,
		);
		expect(trumpetSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-72",
			0.5 * spb,
			4.5,
			0.6,
		);
		voices.dispose();
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
		expect(bassSampler.dispose).not.toHaveBeenCalled();
		expect(trumpetSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(bassSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(trumpetSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("a real jazz loop routes bass, comp, and lead to its sampler", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		const events = compositionForGenre("jazz").events;
		dispatchEvents(voices, events, 0, spb);
		const bass = events.filter(
			(event) => event.kind === "tone" && event.voice === "bass",
		);
		const comp = events.filter(
			(event) => event.kind === "tone" && event.voice === "lead",
		);
		const lead = events.filter(
			(event) => event.kind === "tone" && event.voice === "trumpet",
		);
		expect(bass.length).toBeGreaterThan(0);
		expect(comp.length).toBeGreaterThan(0);
		expect(lead.length).toBeGreaterThan(0);
		expect(bassSampler.triggerAttackRelease).toHaveBeenCalledTimes(bass.length);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			comp.length,
		);
		expect(trumpetSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			lead.length,
		);
		voices.dispose();
	});

	test("jazz comp plays 2 dB under the trumpet lead", () => {
		buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		const trims = nodesOf("Gain").map((node) => node.gain.value);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-2 / 20), 5));
	});

	test("a real pop loop routes cello, piano, and violin to its sampler", () => {
		const voices = buildPop(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		const events = compositionForGenre("pop").events;
		expect(() => dispatchEvents(voices, events, 0, spb)).not.toThrow();
		const bass = events.filter(
			(event) => event.kind === "tone" && event.voice === "bass",
		);
		const comp = events.filter(
			(event) => event.kind === "tone" && event.voice === "pad",
		);
		const lead = events.filter(
			(event) => event.kind === "tone" && event.voice === "lead",
		);
		expect(bass.length).toBeGreaterThan(0);
		expect(comp.length).toBeGreaterThan(0);
		expect(lead.length).toBeGreaterThan(0);
		expect(celloSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			bass.length,
		);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			comp.length,
		);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			lead.length,
		);
		voices.dispose();
		expect(celloSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
		expect(violinSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(celloSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(violinSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("ambient and techno keep their synthesized voices", () => {
		const ambient = buildAmbient(ctx);
		ambient.trigger(toneEvent(72, "pad"), 0);
		expect(pianoSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("PolySynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		ambient.dispose();

		const techno = buildTechno(ctx);
		techno.trigger(toneEvent(33, "bass"), 0);
		techno.trigger({ kind: "kick", time: 0, velocity: 0.9 }, 0);
		expect(pianoSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("MonoSynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		techno.dispose();
	});

	test("techno clap reaches only the clap voice", () => {
		const techno = buildTechno(ctx);
		techno.trigger({ kind: "clap", time: 1, velocity: 0.8 }, 5);
		const noises = nodesOf("NoiseSynth");
		expect(noises).toHaveLength(2);
		const triggered = noises.filter(
			(node) => node.triggerAttackRelease.mock.calls.length > 0,
		);
		expect(triggered).toHaveLength(1);
		expect(triggered[0]?.triggerAttackRelease).toHaveBeenCalledWith(
			"16n",
			5,
			0.8,
		);
		for (const node of nodesOf("MonoSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		for (const node of nodesOf("PolySynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		for (const node of nodesOf("MembraneSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		techno.dispose();
	});

	test("techno drums pass velocity through", () => {
		const techno = buildTechno(ctx);
		techno.trigger({ kind: "hat", time: 0.5, velocity: 0.75 }, 7);
		expect(
			nodesOf("NoiseSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some(
					(call) => call[0] === "16n" && call[1] === 7 && call[2] === 0.75,
				),
			),
		).toBe(true);
		techno.trigger({ kind: "kick", time: 0, velocity: 0.9 }, 8);
		expect(
			nodesOf("MembraneSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some((call) => call[3] === 0.9),
			),
		).toBe(true);
		techno.dispose();
	});

	test("techno stab chords dispatch without breaking mono start-time order", () => {
		toneFakes.nodes.length = 0;
		const techno = buildTechno(ctx);
		const events = compositionForGenre("techno").events;
		expect(() => dispatchEvents(techno, events, 100, spb)).not.toThrow();
		for (const kind of toneFakes.monoKinds) {
			for (const times of scheduledTimes(kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		techno.dispose();
	});

	test("techno dispose tears down the clap chain", () => {
		const techno = buildTechno(ctx);
		const noises = nodesOf("NoiseSynth");
		expect(noises).toHaveLength(2);
		const filters = nodesOf("Filter");
		expect(filters).toHaveLength(1);
		techno.dispose();
		for (const node of [...noises, ...filters]) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf("MembraneSynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf("MonoSynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf("PolySynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
	});
});
