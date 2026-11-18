import { describe, expect, test } from "vitest";
import {
	aWeightingDb,
	BARS_PER_SEMITONE,
	barLevels,
	createVisualState,
	linearBrightness,
	PITCH_CLASSES,
	pitchClassPosition,
	pitchFocus,
	RING_BARS,
	spectralCentroid,
	updateVisuals,
	waveformRms,
} from "./visualizer";

describe("barLevels", () => {
	test("maps silence to zero and full scale to one", () => {
		const silent = new Float32Array(RING_BARS * 4).fill(-100);
		expect(barLevels(silent)).toEqual(new Array(RING_BARS).fill(0));
		const loud = new Float32Array(RING_BARS * 4).fill(-30);
		expect(barLevels(loud)).toEqual(new Array(RING_BARS).fill(1));
	});
});

describe("waveformRms", () => {
	test("measures signal energy", () => {
		expect(waveformRms(new Float32Array(4))).toBe(0);
		expect(waveformRms(new Float32Array([1, -1, 1, -1]))).toBe(1);
	});
});

describe("aWeightingDb", () => {
	test("is normalized to 0 dB at 1 kHz", () => {
		expect(Math.abs(aWeightingDb(1000))).toBeLessThan(0.1);
	});

	test("matches the standard weighting curve", () => {
		expect(Math.abs(aWeightingDb(100) + 19.1)).toBeLessThan(0.6);
		expect(Math.abs(aWeightingDb(50) + 30)).toBeLessThan(0.6);
		expect(Math.abs(aWeightingDb(8000) + 1.1)).toBeLessThan(0.6);
	});
});

describe("pitchClassPosition", () => {
	test("maps A440 to zero and octaves to the same class", () => {
		expect(pitchClassPosition(440)).toBeCloseTo(0, 9);
		expect(
			Math.abs(pitchClassPosition(880) - pitchClassPosition(110)),
		).toBeLessThan(1e-9);
	});

	test("maps C4 near 3 semitones above A", () => {
		expect(Math.abs(pitchClassPosition(261.63) - 3)).toBeLessThan(0.05);
	});
});

describe("ring density", () => {
	test("keeps 96 bars at 8 per semitone", () => {
		expect(PITCH_CLASSES).toBe(12);
		expect(BARS_PER_SEMITONE).toBe(8);
		expect(RING_BARS).toBe(PITCH_CLASSES * BARS_PER_SEMITONE);
	});
});

describe("spectralCentroid", () => {
	test("is silent-safe and centered for flat spectra", () => {
		expect(spectralCentroid(new Array(RING_BARS).fill(0))).toBe(0);
		expect(spectralCentroid(new Array(RING_BARS).fill(1))).toBe(0.5);
	});
});

describe("linearBrightness", () => {
	test("is silent-safe and centered for flat spectra", () => {
		expect(linearBrightness(new Float32Array(256).fill(-100))).toBe(0);
		expect(linearBrightness(new Float32Array(256).fill(-40))).toBeCloseTo(
			0.5,
			5,
		);
	});
});

describe("pitchFocus", () => {
	test("is unfocused for silence and wash", () => {
		expect(pitchFocus(new Array(RING_BARS).fill(0))).toBe(0);
		expect(pitchFocus(new Array(RING_BARS).fill(1))).toBeCloseTo(0, 5);
	});

	test("is fully focused for a single hot bar", () => {
		const levels = new Array(RING_BARS).fill(0);
		levels[0] = 1;
		expect(pitchFocus(levels)).toBeCloseTo(1, 5);
	});

	test("is near one for a pure tone through barLevels", () => {
		const spectrum = new Float32Array(RING_BARS * 4).fill(-100);
		spectrum[10] = -30;
		expect(pitchFocus(barLevels(spectrum))).toBeGreaterThan(0.9);
	});
});

describe("updateVisuals", () => {
	test("decays to the rest state without a signal", () => {
		const viz = createVisualState();
		viz.bars[0] = 1;
		for (let i = 0; i < 60; i += 1) {
			updateVisuals(viz, null, null);
		}
		expect(viz.bars[0]).toBeCloseTo(0, 5);
		expect(viz.scale).toBeCloseTo(1, 5);
		expect(viz.blur).toBeCloseTo(18, 5);
		expect(viz.saturate).toBeCloseTo(0.7, 5);
		expect(viz.brightness).toBeCloseTo(0.8, 5);
		expect(viz.hue).toBeCloseTo(0, 5);
	});

	test("brightens and swells with a live signal", () => {
		const viz = createVisualState();
		const spectrum = new Float32Array(RING_BARS * 4).fill(-40);
		const samples = new Float32Array(1024).fill(0.5);
		updateVisuals(viz, spectrum, samples);
		expect(Math.max(...viz.bars)).toBeGreaterThan(0);
		expect(viz.scale).toBeGreaterThan(1);
		expect(viz.blur).toBeLessThan(18);
	});
});
