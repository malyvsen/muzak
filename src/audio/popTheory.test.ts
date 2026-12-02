import { describe, expect, test } from "vitest";
import {
	chordIntervals,
	composeProgression,
	createRng,
	degreeFunction,
	degreeMidi,
	degreeOffset,
	diatonicStepsBetween,
	fitVoicingInRange,
	nearestScaleTone,
	POP_KEYS,
	pickKey,
	pickOne,
	pickTempo,
	randomInt,
	scaleSteps,
	spellChord,
	transposeDiatonic,
	voicePianoChord,
} from "./popTheory";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "./samples";

describe("seeded rng", () => {
	test("reproduces the same sequence for the same seed", () => {
		const first = createRng(1234);
		const second = createRng(1234);
		const values = Array.from({ length: 8 }, () => first());
		const repeat = Array.from({ length: 8 }, () => second());
		expect(repeat).toEqual(values);
		for (const value of values) {
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});

	test("varies across seeds", () => {
		const first = Array.from({ length: 4 }, () => createRng(1)());
		const second = Array.from({ length: 4 }, () => createRng(2)());
		expect(first).not.toEqual(second);
	});

	test("randomInt stays in bounds and rejects empty ranges", () => {
		const rng = createRng(7);
		for (let index = 0; index < 50; index += 1) {
			const value = randomInt(rng, 88, 113);
			expect(Number.isInteger(value)).toBe(true);
			expect(value).toBeGreaterThanOrEqual(88);
			expect(value).toBeLessThan(113);
		}
		expect(() => randomInt(rng, 5, 5)).toThrow();
	});

	test("pickOne rejects empty lists", () => {
		expect(() => pickOne(createRng(1), [] as const)).toThrow();
	});
});

describe("keys and scales", () => {
	test("covers the friendly centers plus relative minors", () => {
		expect(POP_KEYS).toHaveLength(10);
		const names = POP_KEYS.map((key) => `${key.name}:${key.mode}`).sort();
		expect(names).toEqual(
			[
				"Bb:major",
				"Bm:minor",
				"C:major",
				"D:major",
				"Dm:minor",
				"Em:minor",
				"Am:minor",
				"F:major",
				"G:major",
				"Gm:minor",
			].sort(),
		);
	});

	test("pickKey stays inside the table", () => {
		const rng = createRng(42);
		for (let index = 0; index < 20; index += 1) {
			expect(POP_KEYS).toContain(pickKey(rng));
		}
	});

	test("pickTempo stays in the classical-pop pocket", () => {
		const rng = createRng(9);
		for (let index = 0; index < 20; index += 1) {
			const tempo = pickTempo(rng);
			expect(tempo).toBeGreaterThanOrEqual(88);
			expect(tempo).toBeLessThanOrEqual(112);
		}
	});

	test("degrees follow the diatonic scales", () => {
		expect(scaleSteps("major")).toEqual([0, 2, 4, 5, 7, 9, 11]);
		expect(scaleSteps("minor")).toEqual([0, 2, 3, 5, 7, 8, 10]);
		expect(degreeOffset("major", 1)).toBe(0);
		expect(degreeOffset("major", 5)).toBe(7);
		expect(degreeOffset("minor", 3)).toBe(3);
		expect(() => degreeOffset("major", 8)).toThrow();
	});

	test("degreeMidi stacks octaves past the seventh degree", () => {
		expect(degreeMidi(60, "major", 1)).toBe(60);
		expect(degreeMidi(60, "major", 8)).toBe(72);
		expect(degreeMidi(60, "minor", 8)).toBe(72);
	});
});

describe("functional harmony", () => {
	test("assigns tonic/subdominant/dominant functions per mode", () => {
		expect(degreeFunction("major", 1)).toBe("tonic");
		expect(degreeFunction("major", 4)).toBe("subdominant");
		expect(degreeFunction("major", 5)).toBe("dominant");
		expect(degreeFunction("minor", 1)).toBe("tonic");
		expect(degreeFunction("minor", 4)).toBe("subdominant");
		expect(degreeFunction("minor", 5)).toBe("dominant");
	});

	test("builds original progressions starting on tonic", () => {
		const seen = new Set<string>();
		for (let seed = 1; seed <= 20; seed += 1) {
			const progression = composeProgression(createRng(seed), "major", 4);
			expect(progression).toHaveLength(4);
			expect(progression[0]).toBe(1);
			for (const degree of progression) {
				expect(degree).toBeGreaterThanOrEqual(1);
				expect(degree).toBeLessThanOrEqual(7);
			}
			seen.add(progression.join("-"));
		}
		expect(seen.size).toBeGreaterThan(1);
	});

	test("ends sections with an authentic cadence when asked", () => {
		for (let seed = 1; seed <= 30; seed += 1) {
			const major = composeProgression(createRng(seed), "major", 4, {
				endWithCadence: true,
			});
			expect([5, 7]).toContain(major[major.length - 2]);
			expect(major[major.length - 1]).toBe(1);
			const minor = composeProgression(createRng(seed + 1000), "minor", 5, {
				endWithCadence: true,
			});
			expect([5, 7]).toContain(minor[minor.length - 2]);
			expect(minor[minor.length - 1]).toBe(1);
		}
	});

	test("rejects non-positive lengths", () => {
		expect(() => composeProgression(createRng(1), "major", 0)).toThrow();
	});
});

describe("chords and voicings", () => {
	test("spells triads with root/third/fifth", () => {
		expect(spellChord(60, "major", 1)).toEqual([60, 64, 67]);
		expect(spellChord(60, "major", 5)).toEqual([67, 71, 74]);
		expect(spellChord(57, "minor", 1)).toEqual([57, 60, 64]);
		// Dominant in minor borrows the leading tone: V is major.
		expect(spellChord(57, "minor", 5)).toEqual([64, 68, 71]);
		// Diminished triads keep the minor third and flat fifth.
		expect(spellChord(60, "major", 7)).toEqual([71, 74, 77]);
		expect(spellChord(57, "minor", 2)).toEqual([59, 62, 65]);
		// Minor vii° rises to the leading tone: D# F# A in A minor.
		expect(spellChord(57, "minor", 7)).toEqual([68, 71, 74]);
		expect(chordIntervals("major", 1)).toHaveLength(3);
	});

	test("spells diatonic sevenths per degree", () => {
		expect(spellChord(60, "major", 1, { seventh: true })).toEqual([
			60, 64, 67, 71,
		]);
		expect(spellChord(60, "major", 2, { seventh: true })).toEqual([
			62, 65, 69, 72,
		]);
		expect(spellChord(60, "major", 5, { seventh: true })).toEqual([
			67, 71, 74, 77,
		]);
		expect(spellChord(57, "minor", 5, { seventh: true })).toEqual([
			64, 68, 71, 74,
		]);
		expect(spellChord(57, "minor", 3, { seventh: true })).toEqual([
			60, 64, 67, 71,
		]);
		// Fully-diminished vii°7 stacks another minor third (9 semitones).
		expect(spellChord(57, "minor", 7, { seventh: true })).toEqual([
			68, 71, 74, 77,
		]);
	});

	test("keeps piano voicings inside 60–91 near vendored samples", () => {
		const rng = createRng(11);
		for (let index = 0; index < 30; index += 1) {
			const key = pickKey(rng);
			const tonic = 60 + ((key.tonicPc - 0 + 12) % 12);
			const degree = 1 + Math.floor(rng() * 7);
			const voiced = voicePianoChord(spellChord(tonic, key.mode, degree));
			for (const midi of voiced) {
				expect(midi).toBeGreaterThanOrEqual(60);
				expect(midi).toBeLessThanOrEqual(91);
			}
		}
		const { low, high } = SAMPLE_RANGES.piano;
		for (let midi = low; midi <= high; midi += 1) {
			expect(coverageGaps(SAMPLE_MAPS.piano, midi, midi)).toEqual([]);
		}
	});

	test("fitVoicingInRange shifts octaves into place", () => {
		expect(fitVoicingInRange([40, 44, 47], 60, 91)).toEqual([64, 68, 71]);
		expect(fitVoicingInRange([96, 100, 103], 60, 91)).toEqual([84, 88, 91]);
		expect(() => fitVoicingInRange([], 60, 91)).toThrow();
	});

	test("transposes diatonically along the scale", () => {
		expect(transposeDiatonic(60, "major", 60, 1)).toBe(62);
		expect(transposeDiatonic(60, "major", 62, 1)).toBe(64);
		expect(transposeDiatonic(60, "major", 64, -1)).toBe(62);
		expect(transposeDiatonic(60, "major", 71, 1)).toBe(72);
		expect(transposeDiatonic(57, "minor", 57, 2)).toBe(60);
	});

	test("measures diatonic contours between pitches", () => {
		expect(diatonicStepsBetween(60, "major", 60, 62)).toBe(1);
		expect(diatonicStepsBetween(60, "major", 62, 60)).toBe(-1);
		expect(diatonicStepsBetween(60, "major", 60, 67)).toBe(4);
	});

	test("snaps to the nearest scale tone inside a range", () => {
		expect(nearestScaleTone(60, "major", 61, 60, 91)).toBe(60);
		expect(nearestScaleTone(60, "major", 61, 62, 91)).toBe(62);
		expect(nearestScaleTone(60, "major", 200, 72, 84)).toBe(84);
		expect(nearestScaleTone(60, "major", 0, 72, 84)).toBe(72);
		// Range edges that are off-key resolve to scale tones.
		expect(nearestScaleTone(62, "major", 72, 72, 84) % 12).not.toBe(0);
		for (const midi of [72, 73, 74, 83, 84]) {
			const snapped = nearestScaleTone(62, "major", midi, 72, 84);
			expect(snapped).toBeGreaterThanOrEqual(72);
			expect(snapped).toBeLessThanOrEqual(84);
		}
	});
});
