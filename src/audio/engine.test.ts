import type * as Tone from "tone";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import {
	buildAmbient,
	buildJazz,
	buildPiano,
	buildTechno,
	Engine,
	volumeToDb,
} from "./engine";
import type { GenreId } from "./genres";
import type { MusicEvent, Voice } from "./patterns";
import type { SampleInstrument } from "./samples";

interface FakeNode {
	connect: Mock;
	disconnect: Mock;
	dispose: Mock;
	fan: Mock;
	gain: { value: number };
	start: Mock;
	stop: Mock;
	triggerAttackRelease: Mock;
}

const toneFakes = vi.hoisted(() => ({
	nodes: [] as { instance: FakeNode; kind: string }[],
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
	const node = (kind: string) => {
		return class {
			readonly connect = vi.fn();
			readonly disconnect = vi.fn();
			readonly dispose = vi.fn();
			readonly fan = vi.fn();
			readonly start = vi.fn();
			readonly stop = vi.fn();
			readonly triggerAttackRelease = vi.fn();
			gain = { value: 1 };
			constructor(...args: unknown[]) {
				if (kind === "Gain" && typeof args[0] === "number") {
					this.gain.value = args[0];
				}
				toneFakes.nodes.push({ instance: this, kind });
			}
		};
	};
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
	ensureSampler: vi.fn(),
}));

vi.mock("./samplerCache", () => samplerMocks);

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

let piano: FakeSampler;
let bassSampler: FakeSampler;
let trumpetSampler: FakeSampler;

function toneEvent(midi: number, voice: Voice): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time: 0, velocity: 0.6, voice };
}

function toSampler(fake: FakeSampler): Tone.Sampler {
	return fake as unknown as Tone.Sampler;
}

beforeEach(() => {
	vi.clearAllMocks();
	toneFakes.nodes.length = 0;
	piano = makeSampler();
	bassSampler = makeSampler();
	trumpetSampler = makeSampler();
	const bank: Record<SampleInstrument, Tone.Sampler> = {
		bass: toSampler(bassSampler),
		piano: toSampler(piano),
		trumpet: toSampler(trumpetSampler),
	};
	samplerMocks.ensureSampler.mockImplementation(
		(instrument: SampleInstrument) => Promise.resolve(bank[instrument]),
	);
});

function nodesOf(kind: string): FakeNode[] {
	return toneFakes.nodes
		.filter((node) => node.kind === kind)
		.map((node) => node.instance);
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

	test("start waits for the sampler load before starting the transport", async () => {
		let resolveLoad: (sampler: unknown) => void = () => {
			throw new Error("loader not armed");
		};
		samplerMocks.ensureSampler.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveLoad = resolve;
			}),
		);
		const engine = new Engine();
		const pending = engine.start("invention");
		expect(toneFakes.transport.start).not.toHaveBeenCalled();
		resolveLoad(piano);
		await pending;
		expect(samplerMocks.ensureSampler).toHaveBeenCalledWith("piano");
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(engine.getAnalyser()).not.toBeNull();
	});

	test.each(["invention", "sonatina", "nocturne"] as GenreId[])(
		"%s start loads only the piano sampler",
		async (id) => {
			await new Engine().start(id);
			expect(samplerMocks.ensureSampler).toHaveBeenCalledTimes(1);
			expect(samplerMocks.ensureSampler).toHaveBeenCalledWith("piano");
		},
	);

	test("jazz start loads piano, bass, and trumpet", async () => {
		await new Engine().start("jazz");
		expect(samplerMocks.ensureSampler).toHaveBeenCalledTimes(3);
		expect(samplerMocks.ensureSampler).toHaveBeenCalledWith("piano");
		expect(samplerMocks.ensureSampler).toHaveBeenCalledWith("bass");
		expect(samplerMocks.ensureSampler).toHaveBeenCalledWith("trumpet");
	});

	test.each(["ambient", "techno"] as GenreId[])(
		"%s start needs no samplers",
		async (id) => {
			await new Engine().start(id);
			expect(samplerMocks.ensureSampler).not.toHaveBeenCalled();
			expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		},
	);

	test("start failure propagates after logging", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			samplerMocks.ensureSampler.mockRejectedValueOnce(new Error("offline"));
			const engine = new Engine();
			await expect(engine.start("invention")).rejects.toThrow("offline");
			expect(error).toHaveBeenCalled();
			expect(toneFakes.transport.start).not.toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});

	test("switching genre keeps the shared samplers alive", async () => {
		const engine = new Engine();
		await engine.start("invention");
		await engine.setGenre("jazz");
		expect(piano.dispose).not.toHaveBeenCalled();
		expect(bassSampler.dispose).not.toHaveBeenCalled();
		expect(trumpetSampler.dispose).not.toHaveBeenCalled();
		expect(piano.disconnect).toHaveBeenCalled();
	});

	test("setGenre failure logs instead of throwing", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const engine = new Engine();
			await engine.start("invention");
			samplerMocks.ensureSampler.mockRejectedValueOnce(new Error("offline"));
			await engine.setGenre("jazz");
			expect(error).toHaveBeenCalled();
			expect(piano.dispose).not.toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});
});

describe("voices", () => {
	const spb = 0.5;
	const master = {} as Tone.Gain;
	const reverb = {} as Tone.Reverb;

	test("piano lead plays through the piano sampler", () => {
		const voices = buildPiano(master, reverb, spb, toSampler(piano));
		voices.trigger(toneEvent(60, "lead"), 12.5);
		expect(piano.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(piano.triggerAttackRelease).toHaveBeenCalledWith(
			"note-60",
			0.45 * spb,
			12.5,
			0.6,
		);
		voices.trigger({ kind: "hat", time: 1, velocity: 0.6 }, 2);
		expect(piano.triggerAttackRelease).toHaveBeenCalledTimes(1);
		voices.dispose();
		expect(piano.disconnect).toHaveBeenCalledTimes(2);
		expect(piano.dispose).not.toHaveBeenCalled();
	});

	test("piano voices play both registers through the shared sampler", () => {
		const voices = buildPiano(master, reverb, spb, toSampler(piano));
		voices.trigger(toneEvent(60, "lead"), 12.5);
		voices.trigger(toneEvent(48, "bass"), 12.5);
		expect(piano.triggerAttackRelease).toHaveBeenCalledTimes(2);
		voices.dispose();
		expect(piano.disconnect).toHaveBeenCalledTimes(2);
		expect(piano.dispose).not.toHaveBeenCalled();
	});

	test("jazz bass, comp, and horn each reach their own sampler", () => {
		const voices = buildJazz(master, reverb, spb, {
			bass: toSampler(bassSampler),
			piano: toSampler(piano),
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
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		expect(trumpetSampler.triggerAttackRelease).not.toHaveBeenCalled();
		voices.trigger(toneEvent(83, "lead"), 4.5);
		expect(piano.triggerAttackRelease).toHaveBeenCalledWith(
			"note-83",
			0.45 * spb,
			4.5,
			0.6,
		);
		voices.trigger(
			{
				duration: 0.35,
				kind: "tone",
				midi: 71,
				time: 4.5,
				velocity: 0.45 * 0.9,
				voice: "trumpet",
			},
			4.5,
		);
		expect(trumpetSampler.triggerAttackRelease).toHaveBeenCalledWith(
			"note-71",
			0.35 * spb,
			4.5,
			0.45 * 0.9,
		);
		voices.dispose();
		expect(piano.dispose).not.toHaveBeenCalled();
		expect(bassSampler.dispose).not.toHaveBeenCalled();
		expect(trumpetSampler.dispose).not.toHaveBeenCalled();
		expect(piano.disconnect).toHaveBeenCalledTimes(1);
		expect(bassSampler.disconnect).toHaveBeenCalledTimes(1);
		expect(trumpetSampler.disconnect).toHaveBeenCalledTimes(2);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("jazz comp plays 2 dB under the piano lead", () => {
		buildJazz(master, reverb, spb, {
			bass: toSampler(bassSampler),
			piano: toSampler(piano),
			trumpet: toSampler(trumpetSampler),
		});
		const trims = nodesOf("Gain").map((node) => node.gain.value);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-2 / 20), 5));
	});

	test("ambient and techno keep their synthesized voices", () => {
		const ambient = buildAmbient(master, reverb, spb);
		ambient.trigger(toneEvent(72, "pad"), 0);
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("PolySynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		ambient.dispose();

		const techno = buildTechno(master, reverb, spb);
		techno.trigger(toneEvent(33, "bass"), 0);
		techno.trigger({ kind: "kick", time: 0, velocity: 0.9 }, 0);
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("MonoSynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		techno.dispose();
	});

	test("techno clap reaches only the clap voice", () => {
		const techno = buildTechno(master, reverb, spb);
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
		for (const node of nodesOf("Synth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		for (const node of nodesOf("MembraneSynth")) {
			expect(node.triggerAttackRelease).not.toHaveBeenCalled();
		}
		techno.dispose();
	});

	test("techno drums pass velocity through", () => {
		const techno = buildTechno(master, reverb, spb);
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

	test("techno dispose tears down the clap chain", () => {
		const techno = buildTechno(master, reverb, spb);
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
		for (const node of nodesOf("Synth")) {
			expect(node.dispose).toHaveBeenCalledTimes(1);
		}
	});
});
