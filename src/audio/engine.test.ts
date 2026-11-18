import type * as Tone from "tone";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { buildVoices, Engine, volumeToDb } from "./engine";
import type { MusicEvent, Voice } from "./patterns";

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

const mockEnsurePiano = vi.hoisted(() => vi.fn());

vi.mock("./samplers", () => ({ ensurePiano: mockEnsurePiano }));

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

function toneEvent(midi: number, voice: Voice): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time: 0, velocity: 0.6, voice };
}

function nodesOf(kind: string): FakeNode[] {
	return toneFakes.nodes
		.filter((node) => node.kind === kind)
		.map((node) => node.instance);
}

beforeEach(() => {
	vi.clearAllMocks();
	toneFakes.nodes.length = 0;
	piano = makeSampler();
	mockEnsurePiano.mockResolvedValue(piano as unknown as Tone.Sampler);
});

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

	test("accepts settings before the audio graph exists", async () => {
		const engine = new Engine();
		engine.setVolume(42);
		await engine.setGenre("techno");
		expect(engine.getAnalyser()).toBeNull();
	});

	test("logs failures instead of throwing", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const bogus: string = "chiptune";
			await new Engine().setGenre(bogus as "techno");
			expect(error).toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});

	test("start waits for the piano load before starting the transport", async () => {
		let resolveLoad: (sampler: unknown) => void = () => {
			throw new Error("loader not armed");
		};
		mockEnsurePiano.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveLoad = resolve;
			}),
		);
		const engine = new Engine();
		const pending = engine.start("classical");
		expect(toneFakes.transport.start).not.toHaveBeenCalled();
		resolveLoad(piano);
		await pending;
		expect(mockEnsurePiano).toHaveBeenCalledTimes(1);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(1);
		expect(engine.getAnalyser()).not.toBeNull();
	});

	test("concurrent starts share a single piano load", async () => {
		const engine = new Engine();
		await Promise.all([engine.start("classical"), engine.start("jazz")]);
		expect(mockEnsurePiano).toHaveBeenCalledTimes(2);
		expect(toneFakes.transport.start).toHaveBeenCalledTimes(2);
	});

	test("start failure propagates after logging", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			mockEnsurePiano.mockRejectedValueOnce(new Error("offline"));
			const engine = new Engine();
			await expect(engine.start("classical")).rejects.toThrow("offline");
			expect(error).toHaveBeenCalled();
			expect(toneFakes.transport.start).not.toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});

	test("switching genre keeps the shared sampler alive", async () => {
		const engine = new Engine();
		await engine.start("classical");
		await engine.setGenre("jazz");
		expect(piano.dispose).not.toHaveBeenCalled();
		expect(piano.disconnect).toHaveBeenCalled();
	});

	test("setGenre failure logs instead of throwing", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const engine = new Engine();
			await engine.start("classical");
			mockEnsurePiano.mockRejectedValueOnce(new Error("offline"));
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
	const sampler = () => piano as unknown as Tone.Sampler;

	test("classical lead plays through the shared piano", () => {
		const voices = buildVoices("classical", master, reverb, spb, sampler());
		voices.trigger(toneEvent(60, "lead"), 12.5);
		expect(piano.triggerAttackRelease).toHaveBeenCalledTimes(1);
		expect(piano.triggerAttackRelease).toHaveBeenCalledWith(
			"note-60",
			0.45 * spb,
			12.5,
			0.6,
		);
		voices.trigger({ kind: "hat", time: 1 }, 2);
		expect(piano.triggerAttackRelease).toHaveBeenCalledTimes(1);
		voices.dispose();
		expect(piano.disconnect).toHaveBeenCalledTimes(2);
		expect(piano.dispose).not.toHaveBeenCalled();
	});

	test("jazz bass stays synthesized while comp plays piano", () => {
		const voices = buildVoices("jazz", master, reverb, spb, sampler());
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
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		const bass = nodesOf("MonoSynth");
		expect(bass).toHaveLength(1);
		expect(bass[0]?.triggerAttackRelease).toHaveBeenCalledWith(
			"note-36",
			0.9 * spb,
			4,
			0.6,
		);
		voices.trigger(toneEvent(83, "lead"), 4.5);
		expect(piano.triggerAttackRelease).toHaveBeenCalledWith(
			"note-83",
			0.45 * spb,
			4.5,
			0.6,
		);
		voices.dispose();
		expect(piano.dispose).not.toHaveBeenCalled();
		expect(piano.disconnect).toHaveBeenCalledTimes(1);
		const trims = nodesOf("Gain");
		expect(trims).toHaveLength(1);
		for (const node of trims) {
			expect(node.dispose).toHaveBeenCalled();
		}
		for (const node of bass) {
			expect(node.dispose).toHaveBeenCalled();
		}
	});

	test("jazz comp trims the shared piano back to its old level", () => {
		buildVoices("jazz", master, reverb, spb, sampler());
		const trims = nodesOf("Gain").map((node) => node.gain.value);
		expect(trims).toContainEqual(expect.closeTo(10 ** (-2 / 20), 5));
	});

	test("ambient and techno keep their synthesized voices", () => {
		const ambient = buildVoices("ambient", master, reverb, spb, sampler());
		ambient.trigger(toneEvent(72, "pad"), 0);
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("PolySynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		ambient.dispose();

		const techno = buildVoices("techno", master, reverb, spb, sampler());
		techno.trigger(toneEvent(33, "bass"), 0);
		techno.trigger({ kind: "kick", time: 0 }, 0);
		expect(piano.triggerAttackRelease).not.toHaveBeenCalled();
		expect(
			nodesOf("MonoSynth").some(
				(node) => node.triggerAttackRelease.mock.calls.length > 0,
			),
		).toBe(true);
		techno.dispose();
	});
});
