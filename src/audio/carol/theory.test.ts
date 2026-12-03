import { describe, expect, test } from "vitest";
import { createRandomSource } from "../rng";
import {
	CAROL_A_BARS_MAX,
	CAROL_A_BARS_MIN,
	CAROL_B_BARS,
	CAROL_KEYS,
	CAROL_TAG_BARS_MAX,
	CAROL_TAG_BARS_MIN,
	CAROL_TEMPO_MAX,
	CAROL_TEMPO_MIN,
	CAROLS,
	carolBeatsRange,
	modeOf,
	motifHead,
	motifTail,
	OUTER_CHOICES,
	PODHALE_CHOICES,
	pickCarols,
	resolveMotif,
	TRIO_CHOICES,
	transpose,
} from "./theory";

describe("carol theory", () => {
	test("encodes the seven probed incipits verbatim", () => {
		expect(CAROLS.lulajze.offsets).toEqual([7, 12, 14, 12, 11, 9, 7]);
		expect(CAROLS.bogSieRodzi.offsets).toEqual([7, 12, 12, 12, 14, 12, 11]);
		expect(CAROLS.bogSieRodzi.beatsPerNote).toEqual([
			0.75, 0.25, 1, 1, 1, 1, 2,
		]);
		expect(CAROLS.przybiezeli.offsets).toHaveLength(43);
		expect(CAROLS.przybiezeli.offsets.slice(0, 12)).toEqual([
			0, 11, 0, 2, 4, 2, 4, 5, 7, 9, 7, 12,
		]);
		expect(CAROLS.przybiezeli.offsets.slice(-13)).toEqual([
			5, 5, 5, 7, 5, 4, 2, 4, 5, 9, 4, 2, 0,
		]);
		expect(CAROLS.cichaNoc.offsets).toEqual([
			7, 9, 7, 4, 7, 9, 7, 4, 2, 14, 11, 11, 12, 12, 12, 7, 9, 9, 5, 12, 11, 9,
			7, 9, 7, 4, 4,
		]);
		expect(CAROLS.jezusMalusienki.offsets.slice(0, 7)).toEqual([
			0, 3, 2, 1, 0, 1, -5,
		]);
		expect(CAROLS.jezusMalusienki.offsets).toHaveLength(31);
		expect(CAROLS.ojMaluski.offsets).toEqual([9, 12, 9, 5, 4, 7]);
		expect(CAROLS.hejWDzien.offsets).toEqual([0, 4, 7, 9, 7, 4, 2, 0]);
		for (const motif of Object.values(CAROLS)) {
			expect(motif.offsets.length).toBe(motif.beatsPerNote.length);
			expect(motif.beatsPerNote.every((beat) => beat > 0)).toBe(true);
		}
	});

	test("keeps the probed rhythms", () => {
		expect(CAROLS.jezusMalusienki.beatsPerNote).toEqual(
			Array.from({ length: 31 }, () => 1),
		);
		expect(CAROLS.cichaNoc.beatsPerNote).toEqual(
			Array.from({ length: 9 }, () => [1.5, 1, 0.5]).flat(),
		);
		// Four phrases; only the phrase ends stretch to one beat.
		expect(
			CAROLS.przybiezeli.beatsPerNote.filter((beats) => beats === 1),
		).toHaveLength(4);
		expect(CAROLS.przybiezeli.beatsPerNote).toHaveLength(43);
		expect(CAROLS.ojMaluski.beatsPerNote).toEqual([2, 1, 2, 1, 2, 1]);
	});

	test("transpose adds a constant to every offset", () => {
		expect(transpose([7, 12, 14], 60)).toEqual([67, 72, 74]);
		expect(transpose(CAROLS.lulajze.offsets, 50)).toEqual(
			CAROLS.lulajze.offsets.map((offset) => offset + 50),
		);
	});

	test("marks only Jezus malusieńki minor", () => {
		expect(modeOf("jezusMalusienki")).toBe("minor");
		for (const id of Object.keys(CAROLS)) {
			if (id === "jezusMalusienki") {
				continue;
			}
			expect(modeOf(id as keyof typeof CAROLS)).toBe("major");
		}
	});

	test("resolves the Podhale dialect variant", () => {
		expect(resolveMotif("ojMaluski", false).offsets).toEqual([
			9, 12, 9, 5, 4, 7,
		]);
		expect(resolveMotif("ojMaluski", true).offsets).toEqual([
			9, 12, 9, 6, 4, 7,
		]);
		expect(resolveMotif("hejWDzien", true).offsets).toEqual(
			CAROLS.hejWDzien.offsets,
		);
	});

	test("slices motif heads and tails by beat budget", () => {
		// Dotted fanfare: the first beat holds two notes.
		expect(motifHead(CAROLS.bogSieRodzi, 1)).toEqual({
			beatsPerNote: [0.75, 0.25],
			offsets: [7, 12],
		});
		expect(motifHead(CAROLS.bogSieRodzi, 8).offsets).toEqual(
			CAROLS.bogSieRodzi.offsets,
		);
		expect(motifTail(CAROLS.lulajze, 3)).toEqual({
			beatsPerNote: [1, 1, 1],
			offsets: [11, 9, 7],
		});
		expect(motifTail(CAROLS.lulajze, 8).offsets).toEqual(
			CAROLS.lulajze.offsets,
		);
	});

	test("pickCarols pairs a lullaby Trio with a contrasting major outer", () => {
		const seenTrio = new Set<string>();
		const seenPodhale = new Set<string | null>();
		for (let seed = 0; seed < 50; seed += 1) {
			const selection = pickCarols(createRandomSource(seed));
			expect(TRIO_CHOICES).toContain(selection.trio);
			expect(OUTER_CHOICES).toContain(selection.outer);
			expect(modeOf(selection.outer)).toBe("major");
			expect(selection.outer).not.toBe(selection.trio);
			if (selection.podhale !== null) {
				expect(PODHALE_CHOICES).toContain(selection.podhale);
			}
			seenTrio.add(selection.trio);
			seenPodhale.add(selection.podhale);
		}
		expect(seenTrio).toEqual(new Set(TRIO_CHOICES));
		expect(seenPodhale.has(null)).toBe(true);
		expect(seenPodhale.size).toBeGreaterThan(1);
	});

	test("is deterministic for the same seed", () => {
		expect(pickCarols(createRandomSource(7))).toEqual(
			pickCarols(createRandomSource(7)),
		);
	});

	test("pools cover every carol exactly once", () => {
		expect(
			[...TRIO_CHOICES, ...OUTER_CHOICES, ...PODHALE_CHOICES].sort(),
		).toEqual(Object.keys(CAROLS).sort());
	});

	test("storm tonics resolve to their relative majors", () => {
		expect(CAROL_KEYS).toEqual([
			{ relativeMajorPc: 2, stormMinorPc: 11 },
			{ relativeMajorPc: 5, stormMinorPc: 2 },
			{ relativeMajorPc: 9, stormMinorPc: 6 },
		]);
		for (const key of CAROL_KEYS) {
			expect((key.stormMinorPc + 3) % 12).toBe(key.relativeMajorPc);
		}
	});

	test("bounds tempo and bar-aligned beats", () => {
		expect(CAROL_TEMPO_MIN).toBe(112);
		expect(CAROL_TEMPO_MAX).toBe(138);
		const range = carolBeatsRange();
		const minBars = CAROL_A_BARS_MIN * 2 + CAROL_B_BARS + CAROL_TAG_BARS_MIN;
		const maxBars = CAROL_A_BARS_MAX * 2 + CAROL_B_BARS + CAROL_TAG_BARS_MAX;
		expect(range).toEqual({ max: maxBars * 4, min: minBars * 4 });
		expect(range.min % 4).toBe(0);
		expect(range.max % 4).toBe(0);
	});
});
