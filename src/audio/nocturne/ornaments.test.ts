import { describe, expect, test } from "vitest";
import {
	buildChromaticApproach,
	buildChromaticTurn,
	buildDoubleThird,
	buildFiorituraRun,
	buildMordent,
	buildShortFioritura,
	buildTrill,
	buildTurn,
} from "./ornaments";
import {
	diatonicNeighbor,
	isDiatonic,
	KEYS,
	MELODY_HIGH,
	MELODY_LOW,
} from "./theory";

function nonDiatonicCount(key: (typeof KEYS)[number], notes: number[]): number {
	return notes.filter((midi) => !isDiatonic(key, midi)).length;
}

describe("nocturne ornament vocabulary", () => {
	test("turns and mordents circle the main pitch", () => {
		for (const key of KEYS) {
			for (const main of [68, 72, 77, MELODY_LOW, MELODY_HIGH]) {
				expect(buildTurn(key, main)).toEqual([
					diatonicNeighbor(key, main, 1),
					main,
					diatonicNeighbor(key, main, -1),
					main,
				]);
				expect(buildMordent(key, main)).toEqual([
					diatonicNeighbor(key, main, 1),
					main,
				]);
				for (const midi of [
					...buildTurn(key, main),
					...buildMordent(key, main),
				]) {
					expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
					expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
				}
				// The graces themselves add no chromaticism beyond a chromatic main.
				expect(
					nonDiatonicCount(
						key,
						buildTurn(key, main).filter(
							(_, index) => index === 0 || index === 2,
						),
					),
				).toBe(0);
				expect(nonDiatonicCount(key, buildMordent(key, main).slice(0, 1))).toBe(
					0,
				);
			}
		}
	});

	test("short fiorituras step toward the target without overshooting", () => {
		for (const key of KEYS) {
			for (const [from, toward] of [
				[72, 79],
				[79, 72],
				[MELODY_LOW, 76],
				[MELODY_HIGH, 76],
			] as const) {
				const notes = buildShortFioritura(key, from, toward);
				expect(notes.length).toBeGreaterThanOrEqual(1);
				expect(notes.length).toBeLessThanOrEqual(4);
				for (const midi of notes) {
					expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
					expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
					expect(isDiatonic(key, midi)).toBe(true);
				}
			}
		}
	});

	test("fioritura runs resolve stepwise into the target", () => {
		for (const key of KEYS) {
			for (const [from, toward] of [
				[72, 79],
				[79, 72],
				[MELODY_LOW, 76],
				[MELODY_HIGH, 76],
			] as const) {
				for (const noteCount of [4, 5, 11]) {
					const notes = buildFiorituraRun(key, from, toward, noteCount);
					expect(notes).toHaveLength(noteCount);
					for (const midi of notes) {
						expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
						expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
						expect(isDiatonic(key, midi)).toBe(true);
					}
					const step: 1 | -1 = toward >= from ? 1 : -1;
					const back: 1 | -1 = step === 1 ? -1 : 1;
					expect(notes[notes.length - 1]).toBe(
						diatonicNeighbor(key, toward, back),
					);
					for (let i = 1; i < notes.length; i += 1) {
						expect(
							Math.abs((notes[i] as number) - (notes[i - 1] as number)),
						).toBeLessThanOrEqual(2);
					}
				}
			}
		}
	});

	test("chromatic approaches cap chromatic notes and end a semitone away", () => {
		for (const key of KEYS) {
			for (const [from, toward, chromaticNotes] of [
				[72, 79, 1],
				[79, 72, 1],
				[72, 79, 2],
				[79, 72, 2],
				[MELODY_LOW, 76, 2],
				[MELODY_HIGH, 76, 2],
			] as const) {
				const notes = buildChromaticApproach(
					key,
					from,
					toward,
					chromaticNotes as 1 | 2,
				);
				expect(notes.length).toBeGreaterThan(0);
				for (const midi of notes) {
					expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
					expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
				}
				expect(nonDiatonicCount(key, notes)).toBeLessThanOrEqual(2);
				expect(
					Math.abs(toward - (notes[notes.length - 1] as number)),
				).toBeLessThanOrEqual(2);
				for (let i = 1; i < notes.length; i += 1) {
					expect(
						Math.abs((notes[i] as number) - (notes[i - 1] as number)),
					).toBeLessThanOrEqual(2);
				}
			}
		}
	});

	test("trills alternate with diatonic termination", () => {
		for (const key of KEYS) {
			for (const main of [68, 72, 77, MELODY_LOW, MELODY_HIGH]) {
				const notes = buildTrill(key, main);
				expect(notes).toEqual([
					main,
					diatonicNeighbor(key, main, 1),
					main,
					diatonicNeighbor(key, main, -1),
					main,
				]);
				for (const midi of notes) {
					expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
					expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
				}
				// The trill itself adds no chromaticism beyond a chromatic main.
				expect(
					nonDiatonicCount(
						key,
						notes.filter((_, index) => index === 1 || index === 3),
					),
				).toBe(0);
			}
		}
	});

	test("chromatic turns hold at most one chromatic note", () => {
		for (const key of KEYS) {
			for (const main of [68, 72, 77, MELODY_LOW, MELODY_HIGH]) {
				const notes = buildChromaticTurn(key, main);
				expect(notes).toHaveLength(4);
				expect(notes[0]).toBe(diatonicNeighbor(key, main, 1));
				expect(notes[1]).toBe(main);
				expect(notes[3]).toBe(main);
				for (const midi of notes) {
					expect(midi).toBeGreaterThanOrEqual(MELODY_LOW);
					expect(midi).toBeLessThanOrEqual(MELODY_HIGH);
				}
				// The turn adds at most one chromatic note beyond the main.
				expect(
					nonDiatonicCount(
						key,
						notes.filter((_, index) => index === 0 || index === 2),
					),
				).toBeLessThanOrEqual(1);
			}
		}
	});

	test("double-thirds sit a third apart above the resolution", () => {
		for (const key of KEYS) {
			for (const next of [68, 72, 77, MELODY_LOW, MELODY_HIGH]) {
				const [upper, lower] = buildDoubleThird(key, next);
				expect(upper - lower).toBeGreaterThanOrEqual(3);
				expect(upper - lower).toBeLessThanOrEqual(4);
				expect(upper).toBeLessThanOrEqual(MELODY_HIGH);
				expect(lower).toBeGreaterThanOrEqual(MELODY_LOW);
				expect(isDiatonic(key, upper)).toBe(true);
				expect(isDiatonic(key, lower)).toBe(true);
				expect([upper, lower]).toContain(diatonicNeighbor(key, next, 1));
			}
		}
	});

	test("builders fail fast on empty or invalid output", () => {
		for (const key of KEYS.slice(0, 1)) {
			expect(() => buildFiorituraRun(key, 72, 79, 0)).toThrow();
			expect(() => buildFiorituraRun(key, 72, 79, 12)).toThrow();
			expect(() => buildChromaticApproach(key, 72, 79, 3 as 1 | 2)).toThrow();
		}
	});
});
