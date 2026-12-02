import { describe, expect, test } from "vitest";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "../samples";
import {
	clampViolin,
	diatonicTriadForTonic,
	fitRange,
	majorScaleForTonic,
	SONATINA_KEYS,
	tonicPitchClass,
	triadVoicing,
} from "./theory";

describe("sonatina theory", () => {
	test("allowed keys are C/G/F/D major", () => {
		expect([...SONATINA_KEYS].sort()).toEqual(["C", "D", "F", "G"]);
		expect(tonicPitchClass("C")).toBe(0);
		expect(tonicPitchClass("G")).toBe(7);
		expect(tonicPitchClass("F")).toBe(5);
		expect(tonicPitchClass("D")).toBe(2);
	});

	test("major scales spell the right pitch classes", () => {
		expect(majorScaleForTonic(0)).toEqual([0, 2, 4, 5, 7, 9, 11]);
		expect(majorScaleForTonic(7)).toEqual([7, 9, 11, 0, 2, 4, 6]);
		expect(majorScaleForTonic(5)).toEqual([5, 7, 9, 10, 0, 2, 4]);
		expect(majorScaleForTonic(2)).toEqual([2, 4, 6, 7, 9, 11, 1]);
		// A major is V of D: needed for D-major secondary areas.
		expect(majorScaleForTonic(9)).toEqual([9, 11, 1, 2, 4, 6, 8]);
		expect(() => majorScaleForTonic(12)).toThrow();
	});

	test("diatonic triads follow major/minor/diminished pattern", () => {
		const expected = [
			"major",
			"minor",
			"minor",
			"major",
			"major",
			"minor",
			"diminished",
		] as const;
		for (const key of SONATINA_KEYS) {
			const scale = majorScaleForTonic(tonicPitchClass(key));
			for (const [index, quality] of expected.entries()) {
				const triad = diatonicTriadForTonic(tonicPitchClass(key), index + 1);
				expect(triad.quality).toBe(quality);
				expect(triad.rootPc).toBe(scale[index]);
			}
		}
		expect(diatonicTriadForTonic(0, 1)).toEqual({
			fifthPc: 7,
			quality: "major",
			rootPc: 0,
			thirdPc: 4,
		});
		expect(diatonicTriadForTonic(9, 1)).toMatchObject({ quality: "major" });
		expect(() => diatonicTriadForTonic(0, 0)).toThrow();
	});

	test("inversions stay ascending and keep pitch classes", () => {
		for (const quality of ["major", "minor", "diminished"] as const) {
			for (const inversion of [0, 1, 2] as const) {
				const voicing = triadVoicing(60, quality, inversion);
				expect(voicing).toHaveLength(3);
				expect(voicing[0]).toBeLessThan(voicing[1]);
				expect(voicing[1]).toBeLessThan(voicing[2]);
				expect(new Set(voicing.map((midi) => midi % 12)).size).toBe(3);
			}
		}
		expect(triadVoicing(60, "major", 0)).toEqual([60, 64, 67]);
		expect(triadVoicing(60, "major", 1)).toEqual([64, 67, 72]);
		expect(triadVoicing(60, "major", 2)).toEqual([67, 72, 76]);
		expect(triadVoicing(60, "minor", 0)).toEqual([60, 63, 67]);
		expect(triadVoicing(60, "diminished", 0)).toEqual([60, 63, 66]);
		expect(() => triadVoicing(60, "major", 3 as 0)).toThrow();
	});

	test("violin folding never leaves the sampled range", () => {
		for (let midi = 0; midi <= 127; midi += 1) {
			const violin = clampViolin(midi);
			expect(violin).toBeGreaterThanOrEqual(SAMPLE_RANGES.violin.low);
			expect(violin).toBeLessThanOrEqual(SAMPLE_RANGES.violin.high);
			expect(violin % 12).toBe(midi % 12);
		}
		expect(clampViolin(72)).toBe(72);
		expect(clampViolin(84)).toBe(84);
		expect(fitRange(60, 72, 84)).toBe(72);
	});

	test("folded pitches stay within sampler coverage", () => {
		for (let midi = 0; midi <= 127; midi += 1) {
			expect(
				coverageGaps(SAMPLE_MAPS.violin, clampViolin(midi), clampViolin(midi)),
			).toEqual([]);
		}
	});
});
