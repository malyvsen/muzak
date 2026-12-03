import { describe, expect, test } from "vitest";
import { createRandomSource } from "../rng";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "../samples";
import {
	acheForMode,
	chordIntervals,
	composeProgression,
	composeVintageLoop,
	degreeFunction,
	degreeMidi,
	degreeOffset,
	diatonicStepsBetween,
	fitVoicingInRange,
	liftedTonicPc,
	liftWholeStep,
	nearestScaleTone,
	POP_KEYS,
	POP_TEMPO_MAX,
	POP_TEMPO_MIN,
	pickKey,
	pickTempo,
	popBeatsRange,
	scaleSteps,
	spellChord,
	spellVintageChord,
	transposeDiatonic,
	VINTAGE_MAJOR_FAMILY,
	VINTAGE_MINOR_FAMILY,
	voicePianoChord,
} from "./theory";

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
		const rng = createRandomSource(42);
		for (let index = 0; index < 20; index += 1) {
			expect(POP_KEYS).toContain(pickKey(rng));
		}
	});

	test("pickTempo stays in the driving refrain pocket", () => {
		const rng = createRandomSource(9);
		for (let index = 0; index < 20; index += 1) {
			const tempo = pickTempo(rng);
			expect(tempo).toBeGreaterThanOrEqual(POP_TEMPO_MIN);
			expect(tempo).toBeLessThanOrEqual(POP_TEMPO_MAX);
		}
		expect(popBeatsRange()).toEqual({ max: 140, min: 128 });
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
			const progression = composeProgression(
				createRandomSource(seed),
				"major",
				4,
			);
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
			const major = composeProgression(createRandomSource(seed), "major", 4, {
				endWithCadence: true,
			});
			expect([5, 7]).toContain(major[major.length - 2]);
			expect(major[major.length - 1]).toBe(1);
			const minor = composeProgression(
				createRandomSource(seed + 1000),
				"minor",
				5,
				{
					endWithCadence: true,
				},
			);
			expect([5, 7]).toContain(minor[minor.length - 2]);
			expect(minor[minor.length - 1]).toBe(1);
		}
	});

	test("rejects non-positive lengths", () => {
		expect(() =>
			composeProgression(createRandomSource(1), "major", 0),
		).toThrow();
	});

	test("loops vintage families with one modal ache and cadence close", () => {
		const seen = new Set<string>();
		for (let seed = 1; seed <= 20; seed += 1) {
			const major = composeVintageLoop(createRandomSource(seed), "major", 16);
			expect(major.degrees).toHaveLength(16);
			expect(major.degrees[0]).toBe(1);
			expect(major.degrees[major.degrees.length - 1]).toBe(5);
			for (let index = 0; index < major.degrees.length - 1; index += 1) {
				const degree = major.degrees[index] as number;
				if (index === major.acheIndex) {
					expect(degree).toBe(7);
					continue;
				}
				expect(VINTAGE_MAJOR_FAMILY).toContain(degree);
			}
			expect(major.degrees[major.acheIndex]).toBe(7);
			expect(major.acheIndex).toBeGreaterThanOrEqual(2);
			expect(major.acheIndex).toBeLessThanOrEqual(13);
			seen.add(major.degrees.join("-"));
			const minor = composeVintageLoop(
				createRandomSource(seed + 100),
				"minor",
				8,
			);
			expect(minor.degrees).toHaveLength(8);
			expect(minor.degrees[0]).toBe(1);
			expect(minor.degrees[minor.degrees.length - 1]).toBe(5);
			for (let index = 0; index < minor.degrees.length - 1; index += 1) {
				const degree = minor.degrees[index] as number;
				if (index === minor.acheIndex) {
					expect(degree).toBe(4);
					continue;
				}
				expect(VINTAGE_MINOR_FAMILY).toContain(degree);
			}
			expect(minor.degrees[minor.acheIndex]).toBe(4);
			seen.add(minor.degrees.join("-"));
		}
		expect(seen.size).toBeGreaterThan(1);
		expect(() =>
			composeVintageLoop(createRandomSource(1), "major", 3),
		).toThrow();
	});

	test("spells modal ache and natural minor VII without stray borrowing", () => {
		expect(acheForMode("major")).toBe("flatSeven");
		expect(acheForMode("minor")).toBe("dorianFour");
		expect(spellVintageChord(60, "major", 7, { ache: true })).toEqual([
			70, 74, 77,
		]);
		expect(spellVintageChord(57, "minor", 4, { ache: true })).toEqual([
			62, 66, 69,
		]);
		expect(spellVintageChord(57, "minor", 7)).toEqual([67, 71, 74]);
		expect(spellVintageChord(60, "major", 1)).toEqual([60, 64, 67]);
		expect(
			spellVintageChord(60, "major", 7, { ache: true, seventh: true })[3],
		).toBe(80);
	});

	test("lifts the final a whole step with matched pitch classes", () => {
		expect(liftWholeStep(60)).toBe(62);
		expect(liftedTonicPc(0)).toBe(2);
		expect(liftedTonicPc(11)).toBe(1);
		for (const tonic of [0, 2, 4, 5, 7, 9, 10, 11]) {
			expect(liftedTonicPc(tonic)).toBe((tonic + 2) % 12);
		}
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
		const rng = createRandomSource(11);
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
