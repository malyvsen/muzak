import { describe, expect, test } from "vitest";
import { createRandomSource } from "../rng";
import { carolCharacter } from "./character";
import {
	CAROL_A_BARS_MAX,
	CAROL_A_BARS_MIN,
	CAROL_B_BARS_MAX,
	CAROL_B_BARS_MIN,
	CAROL_TAG_BARS_MAX,
	CAROL_TAG_BARS_MIN,
	CAROL_TEMPO_MAX,
	CAROL_TEMPO_MIN,
	CAROLS,
	type CarolId,
	type CarolMotif,
	carolBeatsRange,
	modeOf,
	motifHead,
	motifTail,
	pickCarols,
	resolveMotif,
	sampleDesign,
	sampleKeys,
	transpose,
} from "./theory";

function characterDistance(aId: string, bId: string): number {
	const a = carolCharacter(
		(CAROLS as Record<string, CarolMotif>)[aId] as CarolMotif,
	);
	const b = carolCharacter(
		(CAROLS as Record<string, CarolMotif>)[bId] as CarolMotif,
	);
	return (
		Math.abs(a.density - b.density) +
		Math.abs(a.stepwiseFraction - b.stepwiseFraction) +
		Math.abs(a.grandeur - b.grandeur)
	);
}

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

	test("picks a uniform protagonist with a distinct contrast", () => {
		const seenProtagonist = new Set<string>();
		for (let seed = 0; seed < 200; seed += 1) {
			const selection = pickCarols(createRandomSource(seed));
			expect(Object.keys(CAROLS)).toContain(selection.protagonist);
			expect(Object.keys(CAROLS)).toContain(selection.contrast);
			expect(Object.keys(CAROLS)).toContain(selection.repriseTail);
			expect(selection.contrast).not.toBe(selection.protagonist);
			seenProtagonist.add(selection.protagonist);
		}
		expect(seenProtagonist).toEqual(new Set(Object.keys(CAROLS)));
	});

	test("favors complementary characters without hard partition", () => {
		const distances: number[] = [];
		const lulajzeContrasts = new Map<string, number>();
		for (let seed = 0; seed < 300; seed += 1) {
			const selection = pickCarols(createRandomSource(seed));
			const distance = characterDistance(
				selection.protagonist,
				selection.contrast,
			);
			distances.push(distance);
			if (selection.protagonist === "lulajze") {
				lulajzeContrasts.set(
					selection.contrast,
					(lulajzeContrasts.get(selection.contrast) ?? 0) + 1,
				);
			}
		}
		// Both near and far pairings stay reachable: bias, not partition.
		expect(Math.min(...distances)).toBeLessThan(0.5);
		expect(Math.max(...distances)).toBeGreaterThan(1.0);
		// A lullaby protagonist draws energetic/majestic contrast more often
		// than its nearest lyrical neighbor, but still sees variety.
		const hejCount = lulajzeContrasts.get("hejWDzien") ?? 0;
		const cichaCount = lulajzeContrasts.get("cichaNoc") ?? 0;
		expect(hejCount).toBeGreaterThan(cichaCount);
		expect(lulajzeContrasts.size).toBeGreaterThan(2);
	});

	test("flows a synthetic eighth carol through selection with no table edit", () => {
		const pool = CAROLS as unknown as Record<string, CarolMotif>;
		const synthetic: CarolMotif = {
			beatsPerNote: [2, 2, 2, 2],
			id: "bogSieRodzi" as CarolId,
			mode: "minor",
			offsets: [-7, -5, -3, -7],
			source: "synthetic long minor lullaby",
		};
		pool.syntheticTest = synthetic;
		try {
			const seen = new Set<string>();
			for (let seed = 0; seed < 300; seed += 1) {
				const selection = pickCarols(createRandomSource(seed));
				expect(selection.contrast).not.toBe(selection.protagonist);
				seen.add(selection.protagonist);
				seen.add(selection.contrast);
				seen.add(selection.repriseTail);
			}
			expect(seen.has("syntheticTest")).toBe(true);
		} finally {
			delete pool.syntheticTest;
		}
	});

	test("is deterministic for the same seed", () => {
		expect(pickCarols(createRandomSource(7))).toEqual(
			pickCarols(createRandomSource(7)),
		);
	});

	test("samples a mode-aware key trajectory from character", () => {
		for (let seed = 0; seed < 100; seed += 1) {
			const jezusKey = sampleKeys(
				createRandomSource(seed),
				"minor",
				carolCharacter(CAROLS.jezusMalusienki),
			);
			expect(jezusKey.move).toBe("nostalgia");
			expect((jezusKey.outerPc + 3) % 12).toBe(jezusKey.middlePc);
		}
		const movesByCarol = new Map<string, Set<string>>();
		for (const [id, motif] of Object.entries(CAROLS)) {
			movesByCarol.set(id, new Set());
			for (let seed = 0; seed < 100; seed += 1) {
				const key = sampleKeys(
					createRandomSource(seed * 17 + id.length),
					motif.mode,
					carolCharacter(motif),
				);
				expect(key.outerPc).toBeGreaterThanOrEqual(0);
				expect(key.outerPc).toBeLessThanOrEqual(11);
				expect(key.middlePc).toBeGreaterThanOrEqual(0);
				expect(key.middlePc).toBeLessThanOrEqual(11);
				if (key.move === "nostalgia") {
					expect((key.outerPc + 3) % 12).toBe(key.middlePc);
				} else if (key.move === "dominant") {
					expect((key.outerPc + 7) % 12).toBe(key.middlePc);
				} else {
					expect((key.outerPc + 5) % 12).toBe(key.middlePc);
				}
				movesByCarol.get(id)?.add(key.move);
			}
		}
		// Major tunes stay reachable across all three moves; minor stays nostalgic.
		for (const [id, moves] of movesByCarol) {
			if (id === "jezusMalusienki") {
				expect(moves).toEqual(new Set(["nostalgia"]));
			} else {
				expect(moves.has("nostalgia")).toBe(true);
				expect(moves.has("dominant")).toBe(true);
				expect(moves.has("subdominant")).toBe(true);
			}
		}
		// Lullaby calm favors nostalgia over dominant inclines.
		let lulajzeNostalgia = 0;
		let hejNostalgia = 0;
		for (let seed = 0; seed < 200; seed += 1) {
			if (
				sampleKeys(
					createRandomSource(seed),
					"major",
					carolCharacter(CAROLS.lulajze),
				).move === "nostalgia"
			) {
				lulajzeNostalgia += 1;
			}
			if (
				sampleKeys(
					createRandomSource(seed),
					"major",
					carolCharacter(CAROLS.hejWDzien),
				).move === "nostalgia"
			) {
				hejNostalgia += 1;
			}
		}
		expect(lulajzeNostalgia).toBeGreaterThan(hejNostalgia);
	});

	test("derives bars and tempo from protagonist character", () => {
		const hejTempos: number[] = [];
		const lulajzeTempos: number[] = [];
		const hejABars: number[] = [];
		const cichaABars: number[] = [];
		const archetypesByCarol = new Map<string, Set<string>>();
		for (const [id, motif] of Object.entries(CAROLS)) {
			archetypesByCarol.set(id, new Set());
			for (let seed = 0; seed < 100; seed += 1) {
				const design = sampleDesign(
					createRandomSource(seed * 31 + id.length),
					carolCharacter(motif),
				);
				expect(design.aBars).toBeGreaterThanOrEqual(CAROL_A_BARS_MIN);
				expect(design.aBars).toBeLessThanOrEqual(CAROL_A_BARS_MAX);
				expect(design.bBars).toBeGreaterThanOrEqual(CAROL_B_BARS_MIN);
				expect(design.bBars).toBeLessThanOrEqual(CAROL_B_BARS_MAX);
				expect(design.tagBars).toBeGreaterThanOrEqual(CAROL_TAG_BARS_MIN);
				expect(design.tagBars).toBeLessThanOrEqual(CAROL_TAG_BARS_MAX);
				expect(design.tempo).toBeGreaterThanOrEqual(CAROL_TEMPO_MIN);
				expect(design.tempo).toBeLessThanOrEqual(CAROL_TEMPO_MAX);
				expect(design.bBars * 4).toBeGreaterThanOrEqual(
					motif.beatsPerNote.reduce((sum, beats) => sum + beats, 0),
				);
				archetypesByCarol.get(id)?.add(design.archetype);
				if (id === "hejWDzien") {
					hejTempos.push(design.tempo);
					hejABars.push(design.aBars);
				}
				if (id === "lulajze") {
					lulajzeTempos.push(design.tempo);
				}
				if (id === "cichaNoc") {
					cichaABars.push(design.aBars);
				}
			}
		}
		const mean = (values: number[]) =>
			values.reduce((sum, v) => sum + v, 0) / values.length;
		expect(mean(hejTempos)).toBeGreaterThan(mean(lulajzeTempos));
		expect(mean(hejABars)).toBeLessThan(mean(cichaABars));
		for (const archetypes of archetypesByCarol.values()) {
			expect(archetypes.has("stormFrame")).toBe(true);
			expect(archetypes.has("cradleFrame")).toBe(true);
			expect(archetypes.has("danceFrame")).toBe(true);
		}
		const range = carolBeatsRange();
		const minBars =
			CAROL_A_BARS_MIN * 2 + CAROL_B_BARS_MIN + CAROL_TAG_BARS_MIN;
		const maxBars =
			CAROL_A_BARS_MAX * 2 + CAROL_B_BARS_MAX + CAROL_TAG_BARS_MAX;
		expect(range).toEqual({ max: maxBars * 4, min: minBars * 4 });
		expect(range.min % 4).toBe(0);
		expect(range.max % 4).toBe(0);
	});
});
