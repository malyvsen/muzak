import type * as Tone from "tone";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { composeAmbientPiece } from "./ambient/compose";
import { HIGH_BAND, LOW_BAND } from "./ambient/theory";
import {
	compositionForGenre,
	type MusicEvent,
	type Voice,
} from "./compositions";
import { dispatchEvents } from "./engine";
import {
	type FakeSampler,
	type FakeToneRecord,
	MONO_KINDS,
	makeSampler,
	nodesOf,
	scheduledTimes,
	toSampler,
} from "./fakeTone";
import { composeNocturne } from "./nocturne/compose";
import type { SampleInstrument } from "./samples";
import { composeTechno } from "./techno/compose";
import {
	buildAmbient,
	buildJazz,
	buildPiano,
	buildPop,
	buildSonatina,
	buildTechno,
} from "./voices";

const toneFakes = vi.hoisted(() => ({
	nodes: [] as FakeToneRecord[],
}));

vi.mock("tone", async (importOriginal) => {
	const actual = await importOriginal<typeof import("tone")>();
	const { createFakeNodeClass } = await import("./fakeTone");
	const node = (kind: string) => createFakeNodeClass(kind, toneFakes.nodes);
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

let bassSampler: FakeSampler;
let celloSampler: FakeSampler;
let pianoSampler: FakeSampler;
let trumpetSampler: FakeSampler;
let violinSampler: FakeSampler;

function toneEvent(midi: number, voice: Voice): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time: 0, velocity: 0.6, voice };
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
		const trims = nodesOf(toneFakes.nodes, "Gain");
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
		const trims = nodesOf(toneFakes.nodes, "Gain");
		expect(trims).toHaveLength(1);
		voices.dispose();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(pianoSampler.disconnect).toHaveBeenCalledWith(trims[0]);
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
	});

	test("each piano generation owns a distinct trim", () => {
		const first = buildPiano(ctx, toSampler(pianoSampler));
		const second = buildPiano(ctx, toSampler(pianoSampler));
		const trims = nodesOf(toneFakes.nodes, "Gain");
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
		const trims = nodesOf(toneFakes.nodes, "Gain").map(
			(node) => node.gain.value,
		);
		expect(trims).toContainEqual(expect.closeTo(1, 5));
	});

	test("consecutive nocturnes chain without mono violations", () => {
		const first = composeNocturne(1);
		const second = composeNocturne(2);
		expect(second.events).not.toEqual(first.events);
		const voices = buildPiano(ctx, toSampler(pianoSampler));
		const spbA = 60 / first.tempo;
		const spbB = 60 / second.tempo;
		expect(() => {
			dispatchEvents(voices, first.events, 0, spbA);
			dispatchEvents(voices, second.events, first.beats * spbA, spbB);
		}).not.toThrow();
		for (const kind of MONO_KINDS) {
			for (const times of scheduledTimes(toneFakes.nodes, kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		voices.dispose();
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
		const trims = nodesOf(toneFakes.nodes, "Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("sonatina accompaniment plays 2 dB under the violin lead", () => {
		buildSonatina(ctx, {
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		const trims = nodesOf(toneFakes.nodes, "Gain").map(
			(node) => node.gain.value,
		);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-2 / 20), 5));
	});

	test("pop accompaniment plays 3 dB under the violin lead", () => {
		buildPop(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		const trims = nodesOf(toneFakes.nodes, "Gain").map(
			(node) => node.gain.value,
		);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-3 / 20), 5));
	});

	test("fixed playback baselines leave velocity headroom", () => {
		const freshVolumes = (start: number, kind: string, arg: number): number[] =>
			toneFakes.nodes
				.slice(start)
				.filter((node) => node.kind === kind)
				.map((node) => (node.args[arg] as { volume: number }).volume);

		let start = toneFakes.nodes.length;
		buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		expect(freshVolumes(start, "MembraneSynth", 0)).toEqual([-16]);
		// Two NoiseSynths: hat first, clap second.
		expect(freshVolumes(start, "NoiseSynth", 0)).toEqual([-20, -18]);

		start = toneFakes.nodes.length;
		buildPop(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		expect(freshVolumes(start, "NoiseSynth", 0)).toEqual([-19, -15]);
		expect(freshVolumes(start, "MembraneSynth", 0)).toEqual([-10]);

		start = toneFakes.nodes.length;
		buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		expect(freshVolumes(start, "MonoSynth", 0)).toEqual([-10]);
		expect(freshVolumes(start, "PolySynth", 1)).toEqual([-12]);
		expect(freshVolumes(start, "MembraneSynth", 0)).toEqual([-6]);
		expect(freshVolumes(start, "NoiseSynth", 0)).toEqual([-16, -13]);

		start = toneFakes.nodes.length;
		buildAmbient(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		expect(freshVolumes(start, "PolySynth", 1)).toEqual([-9]);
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
		const trims = nodesOf(toneFakes.nodes, "Gain");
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
		const trims = nodesOf(toneFakes.nodes, "Gain").map(
			(node) => node.gain.value,
		);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-2 / 20), 5));
	});

	test("jazz kick reaches only the kick voice", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		voices.trigger({ kind: "kick", time: 0, velocity: 0.5 }, 5);
		const membranes = nodesOf(toneFakes.nodes, "MembraneSynth");
		expect(membranes).toHaveLength(1);
		expect(membranes[0]?.triggerAttackRelease).toHaveBeenCalledWith(
			"C1",
			0.4,
			5,
			0.5,
		);
		for (const node of nodesOf(toneFakes.nodes, "NoiseSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		expect(bassSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(pianoSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(trumpetSampler.triggerAttackRelease).not.toHaveBeenCalled();
		voices.dispose();
	});

	test("jazz ride reaches only the hat voice", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		voices.trigger({ kind: "hat", time: 0, velocity: 0.4 }, 6);
		const noises = nodesOf(toneFakes.nodes, "NoiseSynth");
		expect(noises).toHaveLength(2);
		expect(noises[0]?.triggerAttackRelease).toHaveBeenCalledWith("16n", 6, 0.4);
		expect(noises[1]?.triggerAttackRelease).not.toHaveBeenCalled();
		for (const node of nodesOf(toneFakes.nodes, "MembraneSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		voices.dispose();
	});

	test("jazz snare comp reaches only the clap voice", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		voices.trigger({ kind: "clap", time: 1.5, velocity: 0.45 }, 7);
		const noises = nodesOf(toneFakes.nodes, "NoiseSynth");
		expect(noises).toHaveLength(2);
		expect(noises[0]?.triggerAttackRelease).not.toHaveBeenCalled();
		expect(noises[1]?.triggerAttackRelease).toHaveBeenCalledWith(
			"16n",
			7,
			0.45,
		);
		for (const node of nodesOf(toneFakes.nodes, "MembraneSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		voices.dispose();
	});

	test("jazz drums pass velocity through", () => {
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		voices.trigger({ kind: "hat", time: 0, velocity: 0.35 }, 8);
		expect(
			nodesOf(toneFakes.nodes, "NoiseSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some(
					(call) => call[0] === "16n" && call[1] === 8 && call[2] === 0.35,
				),
			),
		).toBe(true);
		voices.trigger({ kind: "kick", time: 0, velocity: 0.55 }, 9);
		expect(
			nodesOf(toneFakes.nodes, "MembraneSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some((call) => call[3] === 0.55),
			),
		).toBe(true);
		voices.dispose();
	});

	test("a full bar of swing drums dispatches without breaking mono order", () => {
		toneFakes.nodes.length = 0;
		const voices = buildJazz(ctx, {
			bass: toSampler(bassSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
		});
		const events: MusicEvent[] = [
			{ kind: "kick", time: 0, velocity: 0.5 },
			{ kind: "hat", time: 0, velocity: 0.4 },
			{ kind: "hat", time: 0.66, velocity: 0.3 },
			{ kind: "kick", time: 1, velocity: 0.5 },
			{ kind: "hat", time: 1, velocity: 0.4 },
			{ kind: "clap", time: 1.5, velocity: 0.45 },
			{ kind: "hat", time: 1.66, velocity: 0.3 },
			{ kind: "kick", time: 2, velocity: 0.5 },
			{ kind: "hat", time: 2, velocity: 0.4 },
			{ kind: "hat", time: 2.66, velocity: 0.3 },
			{ kind: "kick", time: 3, velocity: 0.5 },
			{ kind: "hat", time: 3, velocity: 0.4 },
			{ kind: "clap", time: 3.5, velocity: 0.45 },
			{ kind: "hat", time: 3.66, velocity: 0.3 },
		];
		expect(() => dispatchEvents(voices, events, 100, spb)).not.toThrow();
		for (const kind of MONO_KINDS) {
			for (const times of scheduledTimes(toneFakes.nodes, kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		voices.dispose();
	});

	test("a real pop loop routes cello, piano, violin, and trumpet to its sampler", () => {
		const voices = buildPop(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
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
		const counter = events.filter(
			(event) => event.kind === "tone" && event.voice === "trumpet",
		);
		expect(bass.length).toBeGreaterThan(0);
		expect(comp.length).toBeGreaterThan(0);
		expect(lead.length).toBeGreaterThan(0);
		expect(counter.length).toBeGreaterThan(0);
		expect(celloSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			bass.length,
		);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			comp.length,
		);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			lead.length,
		);
		expect(trumpetSampler.triggerAttackRelease).toHaveBeenCalledTimes(
			counter.length,
		);
		voices.dispose();
		expect(celloSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.dispose).not.toHaveBeenCalled();
		expect(violinSampler.dispose).not.toHaveBeenCalled();
		expect(trumpetSampler.dispose).not.toHaveBeenCalled();
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(celloSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(violinSampler.disconnect).toHaveBeenCalledTimes(2);
		expect(trumpetSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf(toneFakes.nodes, "Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("pop counter-voice reaches trumpet with mono guard", () => {
		const voices = buildPop(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		voices.trigger(
			{
				duration: 0.5,
				kind: "tone",
				midi: 72,
				time: 0,
				velocity: 0.5,
				voice: "trumpet",
			},
			4,
		);
		expect(trumpetSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-72",
			0.5 * spb,
			4,
			0.5,
		);
		expect(violinSampler.triggerAttackRelease).not.toHaveBeenCalled();
		// Mono guard: non-increasing trumpet time fails fast.
		expect(() =>
			voices.trigger(
				{
					duration: 0.5,
					kind: "tone",
					midi: 74,
					time: 1,
					velocity: 0.5,
					voice: "trumpet",
				},
				4,
			),
		).toThrow();
		voices.dispose();
	});

	test("ambient routes lead and pads by register", () => {
		const voices = buildAmbient(ctx, {
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			violin: toSampler(violinSampler),
		});
		voices.trigger(toneEvent(76, "lead"), 1);
		voices.trigger(toneEvent(48, "pad"), 1);
		voices.trigger(toneEvent(79, "pad"), 2);
		voices.trigger(toneEvent(65, "pad"), 3);
		voices.trigger({ kind: "hat", time: 1, velocity: 0.6 }, 4);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-76",
			0.45 * spb,
			1,
			0.6,
		);
		expect(celloSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(celloSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-48",
			0.45 * spb,
			1,
			0.6,
		);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-79",
			0.45 * spb,
			2,
			0.6,
		);
		const washes = nodesOf(toneFakes.nodes, "PolySynth");
		expect(washes).toHaveLength(1);
		expect(washes[0]?.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(washes[0]?.triggerAttackRelease).toHaveBeenCalledWith(
			"note-65",
			0.45 * spb,
			3,
			0.6,
		);
		voices.dispose();
		for (const sampler of [pianoSampler, celloSampler, violinSampler]) {
			expect(sampler.dispose).not.toHaveBeenCalled();
		}
		expect(washes[0]?.dispose).toHaveBeenCalledTimes(1);
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(celloSampler.disconnect).toHaveBeenCalledTimes(2);
		expect(violinSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf(toneFakes.nodes, "Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("real ambient pieces reach every voice without overlap errors", () => {
		let leads = 0;
		let lows = 0;
		let highs = 0;
		let mids = 0;
		for (let seed = 1; seed <= 40; seed += 1) {
			const voices = buildAmbient(ctx, {
				cello: toSampler(celloSampler),
				piano: toSampler(pianoSampler),
				violin: toSampler(violinSampler),
			});
			const { events } = composeAmbientPiece(seed);
			expect(() => dispatchEvents(voices, events, 0, spb)).not.toThrow();
			for (const event of events) {
				if (event.kind !== "tone") {
					continue;
				}
				if (event.voice === "lead") {
					leads += 1;
				} else if (event.midi <= LOW_BAND.high) {
					lows += 1;
				} else if (event.midi >= HIGH_BAND.low) {
					highs += 1;
				} else {
					mids += 1;
				}
			}
			voices.dispose();
		}
		expect(pianoSampler.triggerAttackRelease).toHaveBeenCalledTimes(leads);
		expect(celloSampler.triggerAttackRelease).toHaveBeenCalledTimes(lows);
		expect(violinSampler.triggerAttackRelease).toHaveBeenCalledTimes(highs);
		const washes = nodesOf(toneFakes.nodes, "PolySynth");
		const washTriggers = washes.reduce(
			(total, node) => total + node.triggerAttackRelease.mock.calls.length,
			0,
		);
		expect(washTriggers).toBe(mids);
		// Every palette sounds: droplets hit piano, strings hit cello and
		// violin, wash pieces hit the sine wash.
		expect(leads).toBeGreaterThan(0);
		expect(lows).toBeGreaterThan(0);
		expect(highs).toBeGreaterThan(0);
		expect(mids).toBeGreaterThan(0);
		for (const sampler of [pianoSampler, celloSampler, violinSampler]) {
			expect(sampler.dispose).not.toHaveBeenCalled();
		}
	});

	test("techno keeps its synthesized voices", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		techno.trigger(toneEvent(33, "bass"), 0);
		techno.trigger({ kind: "kick", time: 0, velocity: 0.9 }, 0);
		expect(pianoSampler.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf(toneFakes.nodes, "MonoSynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		techno.dispose();
	});

	test("techno clap reaches only the clap voice", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		techno.trigger({ kind: "clap", time: 1, velocity: 0.8 }, 5);
		const noises = nodesOf(toneFakes.nodes, "NoiseSynth");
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
		for (const node of nodesOf(toneFakes.nodes, "MonoSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		for (const node of nodesOf(toneFakes.nodes, "PolySynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		for (const node of nodesOf(toneFakes.nodes, "MembraneSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		techno.dispose();
	});

	test("techno drums pass velocity through", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		techno.trigger({ kind: "hat", time: 0.5, velocity: 0.75 }, 7);
		expect(
			nodesOf(toneFakes.nodes, "NoiseSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some(
					(call) => call[0] === "16n" && call[1] === 7 && call[2] === 0.75,
				),
			),
		).toBe(true);
		techno.trigger({ kind: "kick", time: 0, velocity: 0.9 }, 8);
		expect(
			nodesOf(toneFakes.nodes, "MembraneSynth").some((node) =>
				node.triggerAttackRelease.mock.calls.some((call) => call[3] === 0.9),
			),
		).toBe(true);
		techno.dispose();
	});

	test("techno stab chords dispatch without breaking mono start-time order", () => {
		toneFakes.nodes.length = 0;
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		const events = compositionForGenre("techno").events;
		expect(() => dispatchEvents(techno, events, 100, spb)).not.toThrow();
		for (const kind of MONO_KINDS) {
			for (const times of scheduledTimes(toneFakes.nodes, kind)) {
				expect(times).toEqual([...times].sort((a, b) => a - b));
			}
		}
		techno.dispose();
	});

	test("techno dispose tears down the clap chain", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		const noises = nodesOf(toneFakes.nodes, "NoiseSynth");
		expect(noises).toHaveLength(2);
		const filters = nodesOf(toneFakes.nodes, "Filter");
		expect(filters).toHaveLength(1);
		techno.dispose();
		for (const node of [...noises, ...filters]) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf(toneFakes.nodes, "MembraneSynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf(toneFakes.nodes, "MonoSynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf(toneFakes.nodes, "PolySynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
	});

	test("techno routes synth bass and stabs away from samplers", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		techno.trigger(toneEvent(40, "bass"), 0);
		techno.trigger(toneEvent(64, "lead"), 0.5);
		expect(
			nodesOf(toneFakes.nodes, "MonoSynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		expect(
			nodesOf(toneFakes.nodes, "PolySynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		for (const sampler of [
			bassSampler,
			celloSampler,
			pianoSampler,
			trumpetSampler,
			violinSampler,
		]) {
			expect(sampler.triggerAttackRelease).not.toHaveBeenCalled();
		}
		techno.dispose();
	});

	test.each([
		{ colour: null, stab: true },
		{ colour: null, stab: false },
		{ colour: "piano", stab: true },
		{ colour: "piano", stab: false },
		{ colour: "cello", stab: true },
		{ colour: "cello", stab: false },
		{ colour: "violin", stab: true },
		{ colour: "violin", stab: false },
		{ colour: "trumpet", stab: true },
		{ colour: "trumpet", stab: false },
		{ colour: "bass", stab: true },
		{ colour: "bass", stab: false },
	] as const)(
		"techno palette colour=%s stab=%s dispatches to the right nodes",
		({ colour, stab }: { colour: SampleInstrument | null; stab: boolean }) => {
			const techno = buildTechno(ctx, {
				bass: toSampler(bassSampler),
				cello: toSampler(celloSampler),
				piano: toSampler(pianoSampler),
				trumpet: toSampler(trumpetSampler),
				violin: toSampler(violinSampler),
			});
			const events: MusicEvent[] = [toneEvent(40, "bass")];
			if (stab) {
				events.push({ ...toneEvent(64, "lead"), time: 0.5 });
			}
			if (colour !== null) {
				events.push(colourEvent(colour));
			}
			events.push({ kind: "kick", time: 2, velocity: 0.9 });
			expect(() => dispatchEvents(techno, events, 100, spb)).not.toThrow();
			expect(bassSampler.triggerAttackRelease.mock.calls.length).toBe(
				colour === "bass" ? 1 : 0,
			);
			expect(celloSampler.triggerAttackRelease.mock.calls.length).toBe(
				colour === "cello" ? 1 : 0,
			);
			expect(pianoSampler.triggerAttackRelease.mock.calls.length).toBe(
				colour === "piano" ? 1 : 0,
			);
			expect(violinSampler.triggerAttackRelease.mock.calls.length).toBe(
				colour === "violin" ? 1 : 0,
			);
			expect(trumpetSampler.triggerAttackRelease.mock.calls.length).toBe(
				colour === "trumpet" ? 1 : 0,
			);
			expect(
				nodesOf(toneFakes.nodes, "PolySynth").some(
					(node) => node.triggerAttackRelease.mock.calls.length > 0,
				),
			).toBe(stab);
			techno.dispose();
			expect(bassSampler.dispose).not.toHaveBeenCalled();
			expect(celloSampler.dispose).not.toHaveBeenCalled();
			expect(pianoSampler.dispose).not.toHaveBeenCalled();
			expect(violinSampler.dispose).not.toHaveBeenCalled();
			expect(trumpetSampler.dispose).not.toHaveBeenCalled();
		},
	);

	test("techno dispose disconnects shared samplers without disposing", () => {
		const techno = buildTechno(ctx, {
			bass: toSampler(bassSampler),
			cello: toSampler(celloSampler),
			piano: toSampler(pianoSampler),
			trumpet: toSampler(trumpetSampler),
			violin: toSampler(violinSampler),
		});
		techno.dispose();
		for (const node of nodesOf(toneFakes.nodes, "MonoSynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const node of nodesOf(toneFakes.nodes, "PolySynth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
		for (const sampler of [
			bassSampler,
			celloSampler,
			pianoSampler,
			trumpetSampler,
			violinSampler,
		]) {
			expect(sampler.dispose).not.toHaveBeenCalled();
			expect(sampler.disconnect).toHaveBeenCalled();
		}
		// Piano runs through a per-generation trim: one disconnect plus trim teardown.
		expect(pianoSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(bassSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(celloSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(violinSampler.disconnect).toHaveBeenCalledTimes(2);
		expect(trumpetSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf(toneFakes.nodes, "Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("real techno pieces dispatch every voice to the right sampler", () => {
		for (let seed = 1; seed <= 20; seed += 1) {
			toneFakes.nodes.length = 0;
			vi.clearAllMocks();
			bassSampler = makeSampler();
			celloSampler = makeSampler();
			pianoSampler = makeSampler();
			trumpetSampler = makeSampler();
			violinSampler = makeSampler();
			const techno = buildTechno(ctx, {
				bass: toSampler(bassSampler),
				cello: toSampler(celloSampler),
				piano: toSampler(pianoSampler),
				trumpet: toSampler(trumpetSampler),
				violin: toSampler(violinSampler),
			});
			const piece = composeTechno(seed);
			expect(() =>
				dispatchEvents(techno, piece.events, 100, 60 / piece.tempo),
			).not.toThrow();
			for (const kind of MONO_KINDS) {
				for (const times of scheduledTimes(toneFakes.nodes, kind)) {
					expect(times).toEqual([...times].sort((a, b) => a - b));
				}
			}
			const countVoice = (voice: Voice) =>
				piece.events.filter(
					(event) => event.kind === "tone" && event.voice === voice,
				).length;
			expect(bassSampler.triggerAttackRelease.mock.calls.length).toBe(
				countVoice("pad"),
			);
			expect(celloSampler.triggerAttackRelease.mock.calls.length).toBe(
				countVoice("cello"),
			);
			expect(pianoSampler.triggerAttackRelease.mock.calls.length).toBe(
				countVoice("piano"),
			);
			expect(violinSampler.triggerAttackRelease.mock.calls.length).toBe(
				countVoice("violin"),
			);
			expect(trumpetSampler.triggerAttackRelease.mock.calls.length).toBe(
				countVoice("trumpet"),
			);
			techno.dispose();
		}
	});
});

function colourEvent(colour: SampleInstrument): MusicEvent {
	switch (colour) {
		case "piano":
			return { ...toneEvent(67, "piano"), time: 1 };
		case "cello":
			return { ...toneEvent(52, "cello"), time: 1 };
		case "violin":
			return { ...toneEvent(76, "violin"), time: 1 };
		case "trumpet":
			return { ...toneEvent(76, "trumpet"), time: 1 };
		case "bass":
			return { ...toneEvent(40, "pad"), time: 1 };
	}
}
