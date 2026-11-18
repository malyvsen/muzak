import { describe, expect, test } from "vitest";
import { genreAt, genreById, genres } from "./genres";

describe("genre catalog", () => {
	test("holds the six piano and launch genres", () => {
		expect(genres.map((genre) => genre.id)).toEqual([
			"invention",
			"sonatina",
			"nocturne",
			"jazz",
			"ambient",
			"techno",
		]);
		for (const genre of genres) {
			expect(genre.name.length).toBeGreaterThan(0);
			expect(genre.sub).toContain(`${genre.bpm} BPM`);
			expect(genre.catalog).toMatch(/^\d{3}$/);
			for (const color of Object.values(genre.palette)) {
				expect(color).toMatch(/^#[0-9a-f]{6}$/);
			}
		}
	});

	test("genreById resolves every catalog entry", () => {
		for (const genre of genres) {
			expect(genreById(genre.id)).toBe(genre);
		}
	});

	test("genreAt wraps around the catalog", () => {
		expect(genreAt(0)).toBe(genres[0]);
		expect(genreAt(genres.length)).toBe(genres[0]);
		expect(genreAt(-1)).toBe(genres[genres.length - 1]);
	});
});
