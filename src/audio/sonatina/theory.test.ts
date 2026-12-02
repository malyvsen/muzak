import { describe, expect, test } from "vitest";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "../samples";
import {
	clampPiano,
	clampViolin,
	diatonicTriad,
	diatonicTriadForTonic,
	fitRange,
	isScaleTone,
	majorScaleForTonic,
	majorScalePitchClasses,
	SONATINA_KEYS,
	scaleDegreePitchClass,
	tonicPitchClass,
	transpose,
	triadVoicing,
} from "./theory";

describe("sonatina theory", () => {
	test("allowed keys are C/G/F/D major", () => {
		expect([...SONATINA_KEYS].sort()).toEqual(["C", "D", "F", "G"]);
	});

	test("major scales spell the right pitch classes", () => {
		expect(majorScalePitchClasses("C")).toEqual([0, 2, 4, 5, 7, 9, 11]);
		expect(majorScalePitchClasses("G")).toEqual([7, 9, 11, 0, 2, 4, 6]);
		expect(majorScalePitchClasses("F")).toEqual([5, 7, 9, 10, 0, 2, 4]);
		expect(majorScalePitchClasses("D")).toEqual([2, 4, 6, 7, 9, 11, 1]);
	});

	test("generic tonic helpers match the keyed versions", () => {
		for (const key of SONATINA_KEYS) {
			const tonic = tonicPitchClass(key);
			expect(majorScaleForTonic(tonic)).toEqual(majorScalePitchClasses(key));
			for (let degree = 1; degree <= 7; degree += 1) {
				expect(diatonicTriadForTonic(tonic, degree)).toEqual(
					diatonicTriad(key, degree),
				);
			}
		}
		// A major is V of D: needed for D-major secondary areas.
		expect(majorScaleForTonic(9)).toEqual([9, 11, 1, 2, 4, 6, 8]);
		expect(diatonicTriadForTonic(9, 1)).toMatchObject({ quality: "major" });
		expect(() => majorScaleForTonic(12)).toThrow();
		expect(() => diatonicTriadForTonic(0, 0)).toThrow();
	});

	test("degrees resolve against the tonic", () => {
		expect(tonicPitchClass("C")).toBe(0);
		expect(tonicPitchClass("G")).toBe(7);
		expect(tonicPitchClass("F")).toBe(5);
		expect(tonicPitchClass("D")).toBe(2);
		expect(scaleDegreePitchClass("C", 1)).toBe(0);
		expect(scaleDegreePitchClass("C", 5)).toBe(7);
		expect(scaleDegreePitchClass("G", 4)).toBe(0);
		expect(scaleDegreePitchClass("D", 7)).toBe(1);
		expect(() => scaleDegreePitchClass("C", 0)).toThrow();
		expect(() => scaleDegreePitchClass("C", 8)).toThrow();
	});

	test("scale membership follows the key", () => {
		expect(isScaleTone("C", 60)).toBe(true);
		expect(isScaleTone("C", 61)).toBe(false);
		expect(isScaleTone("G", 66)).toBe(true);
		expect(isScaleTone("G", 68)).toBe(false);
		expect(isScaleTone("F", 70)).toBe(true);
		expect(isScaleTone("F", 71)).toBe(false);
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
			const scale = majorScalePitchClasses(key);
			for (const [index, quality] of expected.entries()) {
				const triad = diatonicTriad(key, index + 1);
				expect(triad.quality).toBe(quality);
				expect(triad.rootPc).toBe(scale[index]);
			}
		}
		expect(diatonicTriad("C", 1)).toEqual({
			fifthPc: 7,
			quality: "major",
			rootPc: 0,
			thirdPc: 4,
		});
		expect(diatonicTriad("C", 5)).toMatchObject({ quality: "major" });
		expect(diatonicTriad("C", 2)).toMatchObject({ quality: "minor" });
		expect(diatonicTriad("C", 7)).toMatchObject({ quality: "diminished" });
	});

	test("transposition shifts by semitones", () => {
		expect(transpose(60, 7)).toBe(67);
		expect(transpose(67, -7)).toBe(60);
		expect(transpose(60, 0)).toBe(60);
		expect(() => transpose(60, 0.5)).toThrow();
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

	test("clamping never leaves the sampled violin/piano ranges", () => {
		for (let midi = 0; midi <= 127; midi += 1) {
			const violin = clampViolin(midi);
			expect(violin).toBeGreaterThanOrEqual(SAMPLE_RANGES.violin.low);
			expect(violin).toBeLessThanOrEqual(SAMPLE_RANGES.violin.high);
			expect(violin % 12).toBe(midi % 12);
			const piano = clampPiano(midi);
			expect(piano).toBeGreaterThanOrEqual(SAMPLE_RANGES.piano.low);
			expect(piano).toBeLessThanOrEqual(SAMPLE_RANGES.piano.high);
			expect(piano % 12).toBe(midi % 12);
		}
		expect(clampViolin(72)).toBe(72);
		expect(clampViolin(84)).toBe(84);
		expect(clampPiano(60)).toBe(60);
		expect(clampPiano(91)).toBe(91);
		expect(fitRange(60, 72, 84)).toBe(72);
	});

	test("clamped pitches stay within sampler coverage", () => {
		for (let midi = 0; midi <= 127; midi += 1) {
			expect(
				coverageGaps(SAMPLE_MAPS.violin, clampViolin(midi), clampViolin(midi)),
			).toEqual([]);
			expect(
				coverageGaps(SAMPLE_MAPS.piano, clampPiano(midi), clampPiano(midi)),
			).toEqual([]);
		}
	});
});
