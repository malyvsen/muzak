import { describe, expect, test } from "vitest";
import {
	barLevels,
	createVisualState,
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

describe("spectralCentroid", () => {
	test("is silent-safe and centered for flat spectra", () => {
		expect(spectralCentroid(new Array(RING_BARS).fill(0))).toBe(0);
		expect(spectralCentroid(new Array(RING_BARS).fill(1))).toBe(0.5);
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
