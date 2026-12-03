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
	MAJOR_PASTORALS,
	MINOR_LULLABIES,
	modeOf,
	OJ_MALUSKI_SHARP_VARIANT,
	PODHALE_TUNES,
	pickCarols,
	TRIO_LULLABY_CHOICES,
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

	test("transpose adds a constant to every offset", () => {
		expect(transpose([7, 12, 14], 60)).toEqual([67, 72, 74]);
		expect(transpose(CAROLS.lulajze.offsets, 50)).toEqual(
			CAROLS.lulajze.offsets.map((offset) => offset + 50),
		);
	});

	test("splits minor lullabies from major pastorals", () => {
		expect(modeOf("jezusMalusienki")).toBe("minor");
		expect(modeOf("lulajze")).toBe("major");
		expect(modeOf("bogSieRodzi")).toBe("major");
		expect(modeOf(CAROLS.cichaNoc)).toBe("major");
	});

	test("pickCarols pairs a lullaby Trio with a contrasting major outer", () => {
		for (let seed = 0; seed < 20; seed += 1) {
			const selection = pickCarols(createRandomSource(seed), seed);
			expect(["lulajze", "jezusMalusienki"]).toContain(selection.trio);
			expect(modeOf(selection.outer)).toBe("major");
			expect(selection.outer).not.toBe(selection.trio);
		}
	});

	test("odd seeds lean minor for the Trio, even seeds add a Podhale tune", () => {
		for (let seed = 1; seed < 20; seed += 2) {
			expect(pickCarols(createRandomSource(seed), seed).trio).toBe(
				"jezusMalusienki",
			);
		}
		for (let seed = 0; seed < 20; seed += 2) {
			expect(pickCarols(createRandomSource(seed), seed).podhale).not.toBeNull();
		}
	});

	test("groups lullabies, pastorals, and Podhale tunes by mode", () => {
		expect(MINOR_LULLABIES).toEqual(["jezusMalusienki"]);
		expect(MAJOR_PASTORALS).toEqual(["bogSieRodzi", "przybiezeli", "cichaNoc"]);
		expect(PODHALE_TUNES).toEqual(["ojMaluski", "hejWDzien"]);
		expect(TRIO_LULLABY_CHOICES).toEqual(["lulajze", "jezusMalusienki"]);
		for (const id of MINOR_LULLABIES) {
			expect(modeOf(id)).toBe("minor");
		}
		for (const id of [...MAJOR_PASTORALS, ...PODHALE_TUNES]) {
			expect(modeOf(id)).toBe("major");
		}
		expect(OJ_MALUSKI_SHARP_VARIANT).toEqual([9, 12, 9, 6, 4, 7]);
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
