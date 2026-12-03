import { describe, expect, test } from "vitest";
import { carolCharacter } from "./character";
import { CAROLS } from "./theory";

describe("carol character", () => {
	test("derives density, range, and stepwise motion from notes only", () => {
		expect(carolCharacter(CAROLS.hejWDzien).density).toBeCloseTo(2.0, 6);
		expect(carolCharacter(CAROLS.hejWDzien).stepwiseFraction).toBeCloseTo(
			0.5714,
			3,
		);
		expect(carolCharacter(CAROLS.hejWDzien).range).toBe(9);

		expect(carolCharacter(CAROLS.przybiezeli).density).toBeCloseTo(1.8298, 3);
		expect(carolCharacter(CAROLS.przybiezeli).range).toBe(21);
		expect(carolCharacter(CAROLS.przybiezeli).meanStep).toBeCloseTo(2.4286, 3);

		expect(carolCharacter(CAROLS.lulajze).density).toBeCloseTo(1.0, 6);
		expect(carolCharacter(CAROLS.lulajze).beatVariance).toBeCloseTo(0, 6);
		expect(carolCharacter(CAROLS.lulajze).stepwiseFraction).toBeCloseTo(
			0.8333,
			3,
		);
		expect(carolCharacter(CAROLS.lulajze).range).toBe(7);

		expect(carolCharacter(CAROLS.bogSieRodzi).density).toBeCloseTo(1.0, 6);
		expect(carolCharacter(CAROLS.bogSieRodzi).beatVariance).toBeCloseTo(
			0.2321,
			3,
		);

		expect(carolCharacter(CAROLS.cichaNoc).density).toBeCloseTo(1.0, 6);
		expect(carolCharacter(CAROLS.cichaNoc).beatVariance).toBeCloseTo(0.1667, 3);
		expect(carolCharacter(CAROLS.cichaNoc).range).toBe(12);
		expect(carolCharacter(CAROLS.cichaNoc).stepwiseFraction).toBeCloseTo(
			0.6538,
			3,
		);

		expect(carolCharacter(CAROLS.jezusMalusienki).density).toBeCloseTo(1.0, 6);
		expect(carolCharacter(CAROLS.jezusMalusienki).range).toBe(10);
		expect(carolCharacter(CAROLS.jezusMalusienki).stepwiseFraction).toBeCloseTo(
			0.6667,
			3,
		);
		expect(carolCharacter(CAROLS.jezusMalusienki).totalBeats).toBeCloseTo(
			31,
			6,
		);

		expect(carolCharacter(CAROLS.ojMaluski).density).toBeCloseTo(0.6667, 3);
		expect(carolCharacter(CAROLS.ojMaluski).meanBeat).toBeCloseTo(1.5, 6);
		expect(carolCharacter(CAROLS.ojMaluski).beatVariance).toBeCloseTo(0.25, 6);
		expect(carolCharacter(CAROLS.ojMaluski).stepwiseFraction).toBeCloseTo(
			0.2,
			6,
		);
		expect(carolCharacter(CAROLS.ojMaluski).range).toBe(8);
	});

	test("orders lullaby, dance, and fanfare affects", () => {
		const lulajze = carolCharacter(CAROLS.lulajze);
		const hejWDzien = carolCharacter(CAROLS.hejWDzien);
		const bogSieRodzi = carolCharacter(CAROLS.bogSieRodzi);
		for (const character of [lulajze, hejWDzien, bogSieRodzi]) {
			for (const affect of [
				character.calm,
				character.drive,
				character.grandeur,
			]) {
				expect(affect).toBeGreaterThan(0);
				expect(affect).toBeLessThan(1);
			}
		}
		expect(lulajze.calm).toBeGreaterThan(hejWDzien.calm);
		expect(hejWDzien.drive).toBeGreaterThan(lulajze.drive);
		expect(bogSieRodzi.grandeur).toBeGreaterThan(lulajze.grandeur);
	});
});
