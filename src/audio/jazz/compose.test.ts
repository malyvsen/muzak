import { describe, expect, test } from "vitest";
import type { MusicEvent } from "../compositions";
import { composeJazz } from "./compose";

function trumpetNotes(
	events: readonly MusicEvent[],
	fromBeat: number,
	toBeat: number,
): { midi: number; time: number }[] {
	return events
		.flatMap((event) =>
			event.kind === "tone" &&
			event.voice === "trumpet" &&
			event.time >= fromBeat &&
			event.time < toBeat
				? [{ midi: event.midi, time: event.time }]
				: [],
		)
		.sort((a, b) => a.time - b.time);
}

const SEEDS = [
	1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
];

describe("jazz head motive", () => {
	test("is deterministic per seed and varies across seeds", () => {
		expect(composeJazz(3)).toEqual(composeJazz(3));
		const pieces = new Set(
			[0, 1, 2, 3, 4, 5, 6, 7].map((seed) =>
				JSON.stringify(composeJazz(seed).events),
			),
		);
		expect(pieces.size).toBeGreaterThan(1);
	});

	test("composes one rhythm cell per piece instead of fixed shapes", () => {
		const rhythms = new Set<string>();
		for (const seed of SEEDS) {
			const { headMotive } = composeJazz(seed);
			expect(headMotive.offsets.length).toBeGreaterThanOrEqual(4);
			expect(headMotive.offsets.length).toBeLessThanOrEqual(6);
			expect(headMotive.degrees).toHaveLength(headMotive.offsets.length);
			expect(headMotive.offsets[0]).toBe(0);
			for (const [index, offset] of headMotive.offsets.entries()) {
				if (index > 0) {
					expect(offset).toBeGreaterThan(
						headMotive.offsets[index - 1] as number,
					);
				}
				// Swung-eighth grid only, so slice dispatch is unaffected.
				expect(offset * 2).toBe(Math.round(offset * 2));
			}
			for (const degree of headMotive.degrees) {
				expect(degree).toBeGreaterThanOrEqual(0);
				expect(degree).toBeLessThanOrEqual(3);
			}
			rhythms.add(JSON.stringify(headMotive.offsets));
		}
		expect(rhythms.size).toBeGreaterThan(3);
	});

	test("states the motive on the head-in and reprises it varied on the head-out", () => {
		for (const seed of SEEDS) {
			const piece = composeJazz(seed);
			const { events, headMotive, sections } = piece;
			const headInStart = sections.introBars * 4;
			const headOutStart =
				(sections.introBars +
					(sections.chorusCount - 1) * sections.formLength) *
				4;
			const chorusBeats = sections.formLength * 4;
			const headIn = trumpetNotes(
				events,
				headInStart,
				headInStart + chorusBeats,
			);
			const headOut = trumpetNotes(
				events,
				headOutStart,
				headOutStart + chorusBeats,
			);
			expect(headIn.length).toBeGreaterThan(0);
			expect(headOut.length).toBeGreaterThan(0);
			// Opening statement: the motive exactly, on both ends of the piece.
			const openingIn = trumpetNotes(events, headInStart, headInStart + 4);
			const openingOut = trumpetNotes(events, headOutStart, headOutStart + 4);
			expect(openingIn).toHaveLength(headMotive.offsets.length);
			expect(openingOut).toHaveLength(headMotive.offsets.length);
			const relative = (
				notes: { midi: number; time: number }[],
				start: number,
			): number[] =>
				notes.map((note) => Math.round((note.time - start) * 1e9) / 1e9);
			expect(relative(openingOut, headOutStart)).toEqual(
				relative(openingIn, headInStart),
			);
			expect(openingOut.map((note) => note.midi)).toEqual(
				openingIn.map((note) => note.midi),
			);
			// Turnaround contrast: sparser than the statement.
			const turnaroundIn = trumpetNotes(
				events,
				headInStart + chorusBeats - 8,
				headInStart + chorusBeats - 4,
			);
			expect(turnaroundIn.length).toBeGreaterThan(0);
			expect(turnaroundIn.length).toBeLessThan(openingIn.length);
			// Reprise is varied, never note-identical.
			expect(headOut).not.toEqual(headIn);
		}
	});
});
