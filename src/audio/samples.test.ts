import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
	basePath,
	coverageGaps,
	nearestSampleMidi,
	SAMPLE_BUDGET_BYTES,
	SAMPLE_MAPS,
	SAMPLE_RANGES,
	type SampleInstrument,
} from "./samples";

const INSTRUMENTS = Object.keys(SAMPLE_MAPS) as SampleInstrument[];

function onDisk(instrument: string, file: string): string {
	return join(process.cwd(), "public", "samples", instrument, file);
}

describe("sample manifest", () => {
	test("every mapped file exists on disk", () => {
		for (const instrument of INSTRUMENTS) {
			const map = SAMPLE_MAPS[instrument];
			expect(Object.keys(map).length).toBeGreaterThan(0);
			for (const file of Object.values(map)) {
				expect(statSync(onDisk(instrument, file)).isFile()).toBe(true);
			}
		}
	});

	test("mapped files are unique per instrument", () => {
		for (const instrument of INSTRUMENTS) {
			const files = Object.values(SAMPLE_MAPS[instrument]);
			expect(new Set(files).size).toBe(files.length);
		}
	});

	test("covers the required ranges with no gap over 3 semitones", () => {
		for (const instrument of INSTRUMENTS) {
			const { low, high } = SAMPLE_RANGES[instrument];
			expect(coverageGaps(SAMPLE_MAPS[instrument], low, high)).toEqual([]);
		}
	});

	test("nearest sample snaps to the closest vendored pitch", () => {
		expect(nearestSampleMidi(SAMPLE_MAPS.bass, 29)).toBe(28);
		expect(nearestSampleMidi(SAMPLE_MAPS.bass, 48)).toBe(49);
		expect(nearestSampleMidi(SAMPLE_MAPS.cello, 36)).toBe(36);
		expect(nearestSampleMidi(SAMPLE_MAPS.cello, 59)).toBe(60);
		expect(nearestSampleMidi(SAMPLE_MAPS.piano, 60)).toBe(60);
		expect(nearestSampleMidi(SAMPLE_MAPS.piano, 61)).toBe(60);
		expect(nearestSampleMidi(SAMPLE_MAPS.trumpet, 71)).toBe(70);
		expect(nearestSampleMidi(SAMPLE_MAPS.trumpet, 76)).toBe(77);
		expect(nearestSampleMidi(SAMPLE_MAPS.trumpet, 79)).toBe(77);
		expect(nearestSampleMidi(SAMPLE_MAPS.violin, 72)).toBe(72);
		expect(nearestSampleMidi(SAMPLE_MAPS.violin, 78)).toBe(79);
		expect(nearestSampleMidi(SAMPLE_MAPS.violin, 83)).toBe(84);
	});

	test("stays under the bundle budget", () => {
		let total = 0;
		for (const instrument of INSTRUMENTS) {
			for (const file of Object.values(SAMPLE_MAPS[instrument])) {
				total += statSync(onDisk(instrument, file)).size;
			}
		}
		expect(total).toBeGreaterThan(0);
		expect(total).toBeLessThan(SAMPLE_BUDGET_BYTES);
	});

	test("base paths point at the bundled samples folders", () => {
		for (const instrument of INSTRUMENTS) {
			expect(basePath(instrument)).toContain(`samples/${instrument}/`);
		}
	});
});
