import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
	BASS_MAP,
	basePath,
	coverageGaps,
	nearestSampleMidi,
	PIANO_MAP,
	SAMPLE_BUDGET_BYTES,
	type SampleMap,
	TRUMPET_MAP,
} from "./samples";

const MAPS: Record<string, SampleMap> = {
	bass: BASS_MAP,
	piano: PIANO_MAP,
	trumpet: TRUMPET_MAP,
};

function onDisk(instrument: string, file: string): string {
	return join(process.cwd(), "public", "samples", instrument, file);
}

describe("sample manifest", () => {
	test("every mapped file exists on disk", () => {
		for (const [instrument, map] of Object.entries(MAPS)) {
			expect(Object.keys(map).length).toBeGreaterThan(0);
			for (const file of Object.values(map)) {
				expect(statSync(onDisk(instrument, file)).isFile()).toBe(true);
			}
		}
	});

	test("mapped files are unique per instrument", () => {
		for (const map of Object.values(MAPS)) {
			const files = Object.values(map);
			expect(new Set(files).size).toBe(files.length);
		}
	});

	test("covers the required ranges with no gap over 3 semitones", () => {
		expect(coverageGaps(PIANO_MAP, 60, 91)).toEqual([]);
		expect(coverageGaps(BASS_MAP, 29, 48)).toEqual([]);
		expect(coverageGaps(TRUMPET_MAP, 71, 79)).toEqual([]);
	});

	test("nearest sample snaps to the closest vendored pitch", () => {
		expect(nearestSampleMidi(PIANO_MAP, 60)).toBe(60);
		expect(nearestSampleMidi(PIANO_MAP, 61)).toBe(60);
		expect(nearestSampleMidi(BASS_MAP, 29)).toBe(28);
		expect(nearestSampleMidi(BASS_MAP, 48)).toBe(49);
		expect(nearestSampleMidi(TRUMPET_MAP, 71)).toBe(70);
		expect(nearestSampleMidi(TRUMPET_MAP, 76)).toBe(77);
		expect(nearestSampleMidi(TRUMPET_MAP, 79)).toBe(77);
	});

	test("stays under the bundle budget", () => {
		let total = 0;
		for (const [instrument, map] of Object.entries(MAPS)) {
			for (const file of Object.values(map)) {
				total += statSync(onDisk(instrument, file)).size;
			}
		}
		expect(total).toBeGreaterThan(0);
		expect(total).toBeLessThan(SAMPLE_BUDGET_BYTES);
	});

	test("base paths point at the bundled samples folders", () => {
		expect(basePath("piano")).toContain("samples/piano/");
		expect(basePath("bass")).toContain("samples/bass/");
		expect(basePath("trumpet")).toContain("samples/trumpet/");
	});
});
