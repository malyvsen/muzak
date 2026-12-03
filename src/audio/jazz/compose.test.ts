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

const ARC_SEEDS = [
	1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
	23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41,
	42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60,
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

describe("jazz solo arc", () => {
	test("rises from statement to peak across the solo choruses", () => {
		const densities: { first: number; final: number }[] = [];
		const registers: { first: number; final: number }[] = [];
		for (const seed of ARC_SEEDS) {
			const piece = composeJazz(seed);
			const { events, sections } = piece;
			if (sections.chorusCount !== 4) {
				continue;
			}
			const firstStart = (sections.introBars + sections.formLength) * 4;
			const finalStart = (sections.introBars + 2 * sections.formLength) * 4;
			const chorusBeats = sections.formLength * 4;
			const first = trumpetNotes(events, firstStart, firstStart + chorusBeats);
			const final = trumpetNotes(events, finalStart, finalStart + chorusBeats);
			expect(first.length).toBeGreaterThan(0);
			expect(final.length).toBeGreaterThan(0);
			densities.push({
				final: final.length / sections.formLength,
				first: first.length / sections.formLength,
			});
			const mean = (notes: { midi: number }[]): number =>
				notes.reduce((sum, note) => sum + note.midi, 0) / notes.length;
			registers.push({ final: mean(final), first: mean(first) });
		}
		expect(densities.length).toBeGreaterThanOrEqual(3);
		const mean = (values: number[]): number =>
			values.reduce((sum, value) => sum + value, 0) / values.length;
		const firstDensity = mean(densities.map((entry) => entry.first));
		const finalDensity = mean(densities.map((entry) => entry.final));
		expect(finalDensity).toBeGreaterThan(firstDensity * 1.1);
		const firstRegister = mean(registers.map((entry) => entry.first));
		const finalRegister = mean(registers.map((entry) => entry.final));
		expect(finalRegister - firstRegister).toBeGreaterThanOrEqual(2);
	});

	test("leaves a breath bar before the head-out return", () => {
		let checked = 0;
		for (const seed of ARC_SEEDS) {
			const piece = composeJazz(seed);
			const { events, sections } = piece;
			if (sections.chorusCount !== 4) {
				continue;
			}
			const finalStart = (sections.introBars + 2 * sections.formLength) * 4;
			const chorusBeats = sections.formLength * 4;
			const closing = trumpetNotes(
				events,
				finalStart + chorusBeats - 4,
				finalStart + chorusBeats,
			);
			expect(closing).toHaveLength(0);
			const peak = trumpetNotes(
				events,
				finalStart + chorusBeats / 2 - 8,
				finalStart + chorusBeats / 2 + 8,
			);
			expect(peak.length).toBeGreaterThan(0);
			checked += 1;
		}
		expect(checked).toBeGreaterThanOrEqual(3);
	});
});

function compOnsets(
	events: readonly MusicEvent[],
	fromBeat: number,
	toBeat: number,
): number[] {
	return [
		...new Set(
			events.flatMap((event) =>
				event.kind === "tone" &&
				event.voice === "lead" &&
				event.time >= fromBeat &&
				event.time < toBeat
					? [event.time]
					: [],
			),
		),
	].sort((a, b) => a - b);
}

describe("jazz rhythm section", () => {
	test("comping thickens toward the final solo", () => {
		const counts: { first: number; final: number }[] = [];
		for (const seed of ARC_SEEDS) {
			const piece = composeJazz(seed);
			const { events, sections } = piece;
			if (sections.chorusCount !== 4) {
				continue;
			}
			const chorusBeats = sections.formLength * 4;
			const first = compOnsets(
				events,
				(sections.introBars + sections.formLength) * 4,
				(sections.introBars + sections.formLength) * 4 + chorusBeats,
			);
			const final = compOnsets(
				events,
				(sections.introBars + 2 * sections.formLength) * 4,
				(sections.introBars + 2 * sections.formLength) * 4 + chorusBeats,
			);
			counts.push({
				final: final.length / sections.formLength,
				first: first.length / sections.formLength,
			});
		}
		expect(counts.length).toBeGreaterThanOrEqual(3);
		const mean = (values: number[]): number =>
			values.reduce((sum, value) => sum + value, 0) / values.length;
		expect(mean(counts.map((entry) => entry.final))).toBeGreaterThan(
			mean(counts.map((entry) => entry.first)) * 1.3,
		);
	});

	test("scores one break bar per piece with the drums filling", () => {
		for (const seed of SEEDS) {
			const piece = composeJazz(seed);
			const { events, sections } = piece;
			const { breakBar } = sections;
			const relative = breakBar - sections.introBars;
			// Inside a solo chorus, never on a head, tag, or turnaround bar.
			expect(relative).toBeGreaterThanOrEqual(sections.formLength);
			expect(relative).toBeLessThan(
				(sections.chorusCount - 1) * sections.formLength,
			);
			expect(relative % sections.formLength).not.toBe(sections.formLength - 1);
			const bass = events.filter(
				(event) =>
					event.kind === "tone" &&
					event.voice === "bass" &&
					event.time >= breakBar * 4 &&
					event.time < breakBar * 4 + 4,
			);
			const comp = compOnsets(events, breakBar * 4, breakBar * 4 + 4);
			const claps = events.filter(
				(event) =>
					event.kind === "clap" &&
					event.time >= breakBar * 4 &&
					event.time < breakBar * 4 + 4,
			);
			expect(bass.length).toBeLessThanOrEqual(1);
			expect(comp.length).toBeLessThanOrEqual(1);
			expect(claps.length).toBeGreaterThanOrEqual(3);
		}
	});

	test("varies intro and tag shapes across pieces", () => {
		const intros = new Set<string>();
		const tags = new Set<string>();
		for (const seed of SEEDS) {
			const { sections } = composeJazz(seed);
			intros.add(sections.introBars === 0 ? "none" : sections.introKind);
			tags.add(sections.tagKind);
		}
		expect(intros.size).toBeGreaterThanOrEqual(2);
		expect(tags.size).toBeGreaterThanOrEqual(2);
	});
});

describe("jazz steady time", () => {
	test("keeps notes bit-stable with a deterministic map", () => {
		expect(composeJazz(11)).toEqual(composeJazz(11));
		const maps = new Set(
			[1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
				JSON.stringify(composeJazz(seed).tempoMap),
			),
		);
		expect(maps.size).toBeGreaterThan(1);
	});

	test("pushes barely behind the final solo and holds the tag", () => {
		const pushes: number[] = [];
		for (const seed of SEEDS) {
			const piece = composeJazz(seed);
			const { sections, tempo } = piece;
			const map = piece.tempoMap ?? [];
			expect(map).toHaveLength(6);
			for (let index = 1; index < map.length; index += 1) {
				expect(map[index]?.beat).toBeGreaterThan(
					map[index - 1]?.beat as number,
				);
				expect(map[index]?.tempo).toBeGreaterThan(0);
				expect(Number.isFinite(map[index]?.tempo)).toBe(true);
			}
			const finalSoloStart =
				(sections.introBars +
					(sections.chorusCount - 2) * sections.formLength) *
				4;
			const headOutStart =
				(sections.introBars +
					(sections.chorusCount - 1) * sections.formLength) *
				4;
			const tagStart =
				(sections.introBars + sections.chorusCount * sections.formLength) * 4;
			expect(map[0]).toEqual({ beat: 0, tempo });
			// Nominal time through the head-in and early solos.
			expect(map[1]).toEqual({ beat: finalSoloStart, tempo });
			// Barely-there excitement push behind the final solo only.
			expect(map[2]?.beat).toBe(finalSoloStart + sections.formLength * 2);
			const push = (map[2]?.tempo as number) / tempo;
			expect(push).toBeGreaterThanOrEqual(1);
			expect(push).toBeLessThanOrEqual(1.021);
			pushes.push(push);
			// Straight back to nominal on the head-out downbeat.
			expect(map[3]).toEqual({ beat: headOutStart, tempo });
			expect(map[4]).toEqual({ beat: tagStart, tempo });
			// Held tag downbeat resolving into the trailing silence.
			expect(map[5]?.beat).toBe(tagStart + 4);
			const hold = (map[5]?.tempo as number) / tempo;
			expect(hold).toBeLessThan(1);
			expect(hold).toBeGreaterThanOrEqual(0.79);
		}
		const mean = pushes.reduce((sum, value) => sum + value, 0) / pushes.length;
		expect(mean).toBeGreaterThan(1.005);
	});
});
