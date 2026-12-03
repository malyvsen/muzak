import { describe, expect, test } from "vitest";
import { genreAt, genreById, genres, neighborGenre } from "./genres";

describe("genre catalog", () => {
	test("holds the seven genres", () => {
		expect(genres.map((genre) => genre.id)).toEqual([
			"sonatina",
			"nocturne",
			"carol",
			"ambient",
			"jazz",
			"pop",
			"techno",
		]);
		for (const genre of genres) {
			expect(genre.name.length).toBeGreaterThan(0);
			expect(genre.bpm).toBeGreaterThan(0);
			expect(genre.catalog).toMatch(/^\d{3}$/);
			expect(Object.keys(genre.palette).sort()).toEqual([
				"orbA",
				"orbB",
				"orbC",
			]);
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

	test("neighborGenre steps relative to an id", () => {
		expect(neighborGenre("sonatina", 1)?.id).toBe("nocturne");
		expect(neighborGenre("nocturne", 1)?.id).toBe("carol");
		expect(neighborGenre("sonatina", -1)?.id).toBe("techno");
		expect(neighborGenre("techno", 1)?.id).toBe("sonatina");
	});
});
