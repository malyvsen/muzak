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
		expect(barLevels(silent, 48000)).toEqual(new Array(RING_BARS).fill(0));
		const loud = new Float32Array(RING_BARS * 4).fill(-30);
		expect(barLevels(loud, 48000)).toEqual(new Array(RING_BARS).fill(1));
	});

	test("maps negative infinity silence to zero", () => {
		const silent = new Float32Array(RING_BARS * 4).fill(
			Number.NEGATIVE_INFINITY,
		);
		expect(barLevels(silent, 48000)).toEqual(new Array(RING_BARS).fill(0));
	});

	test("peaks a 440 Hz tone at bar 0", () => {
		const levels = barLevels(toneSpectrum(440, -30), 48000);
		expect(argmax(levels)).toBe(0);
	});

	test("stacks octaves onto the same bar", () => {
		const low = barLevels(toneSpectrum(110, -30), 48000);
		const high = barLevels(toneSpectrum(440, -30), 48000);
		expect(argmax(low)).toBe(argmax(high));
	});

	test("dims a low tone with A-weighting", () => {
		const frequency = 110;
		const db = -30;
		const levels = barLevels(toneSpectrum(frequency, db), 48000);
		const weighted = Math.max(...levels);
		const bin = Math.round((frequency * TONE_BINS * 2) / 48000);
		const actual = (bin * 48000) / (TONE_BINS * 2);
		const position = (pitchClassPosition(actual) / 12) * RING_BARS;
		const fraction = position - Math.floor(position);
		const share = Math.max(1 - fraction, fraction);
		const unweightedPower = 10 ** (db / 10) * share;
		const unweighted = (10 * Math.log10(unweightedPower + 1e-12) + 90) / 60;
		expect(weighted).toBeLessThan(unweighted);
	});

	test("peaks a C4 tone near bar 24", () => {
		const levels = barLevels(toneSpectrum(261.63, -30), 48000);
		expect(Math.abs(argmax(levels) - 24)).toBeLessThanOrEqual(2);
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
		// Triangular splat shares a tone across two bars, so focus sits near
		// 0.85 instead of 1.
		expect(pitchFocus(barLevels(spectrum, 48000))).toBeGreaterThan(0.8);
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

const TONE_BINS = 16384;

function toneSpectrum(
	frequencyHz: number,
	db: number,
	sampleRate = 48000,
	bins = TONE_BINS,
): Float32Array {
	const spectrum = new Float32Array(bins).fill(Number.NEGATIVE_INFINITY);
	const fftSize = bins * 2;
	const bin = Math.round((frequencyHz * fftSize) / sampleRate);
	spectrum[bin] = db;
	return spectrum;
}

function argmax(levels: readonly number[]): number {
	let best = 0;
	for (let i = 1; i < levels.length; i += 1) {
		if ((levels[i] ?? 0) > (levels[best] ?? 0)) {
			best = i;
		}
	}
	return best;
}
