import { describe, expect, test } from "vitest";
import { type GenreId, genres } from "./genres";
import {
	ambientPattern,
	classicalPattern,
	jazzPattern,
	LOOP_BEATS,
	mulberry32,
	patternForGenre,
	SCALE,
	technoPattern,
	type Voice,
} from "./patterns";

const patternIds: GenreId[] = ["classical", "jazz", "ambient", "techno"];

describe("genre catalog", () => {
	test("holds the four launch genres", () => {
		expect(genres.map((genre) => genre.id)).toEqual(patternIds);
		for (const genre of genres) {
			expect(genre.name.length).toBeGreaterThan(0);
			expect(genre.sub).toContain(`${genre.bpm} BPM`);
			expect(genre.catalog).toMatch(/^ULR — \d{3}$/);
			for (const color of Object.values(genre.palette)) {
				expect(color).toMatch(/^#[0-9a-f]{6}$/);
			}
		}
	});
});

describe("generative patterns", () => {
	test("every emitted pitch stays in-scale", () => {
		for (const id of patternIds) {
			const beats = LOOP_BEATS[id];
			for (const seed of [1, 7, 42]) {
				const events = patternForGenre(id)(mulberry32(seed));
				const tones = events.filter((event) => event.kind === "tone");
				expect(tones.length).toBeGreaterThan(0);
				for (const tone of tones) {
					expect(SCALE).toContain(((tone.midi % 12) + 12) % 12);
					expect(tone.time).toBeGreaterThanOrEqual(0);
					expect(tone.time).toBeLessThan(beats);
					expect(tone.duration).toBeGreaterThan(0);
					expect(tone.velocity).toBeGreaterThan(0);
					expect(tone.velocity).toBeLessThanOrEqual(1);
				}
			}
		}
	});

	test("each genre exercises its own voices", () => {
		const expected: Record<GenreId, Voice[]> = {
			ambient: ["lead", "pad"],
			classical: ["lead"],
			jazz: ["bass", "lead"],
			techno: ["bass", "lead"],
		};
		for (const id of patternIds) {
			const voices = new Set(
				patternForGenre(id)(mulberry32(3))
					.filter((event) => event.kind === "tone")
					.map((tone) => tone.voice),
			);
			expect([...voices].sort()).toEqual(expected[id]);
		}
	});

	test("same seed replays the same loop", () => {
		for (const id of patternIds) {
			expect(patternForGenre(id)(mulberry32(9))).toEqual(
				patternForGenre(id)(mulberry32(9)),
			);
		}
	});

	test("different seeds diverge", () => {
		for (const id of patternIds) {
			expect(patternForGenre(id)(mulberry32(11))).not.toEqual(
				patternForGenre(id)(mulberry32(12)),
			);
		}
	});

	test("patternForGenre dispatches to the per-genre function", () => {
		const cases = [
			{ fn: classicalPattern, id: "classical" as GenreId },
			{ fn: jazzPattern, id: "jazz" as GenreId },
			{ fn: ambientPattern, id: "ambient" as GenreId },
			{ fn: technoPattern, id: "techno" as GenreId },
		];
		for (const { fn, id } of cases) {
			expect(patternForGenre(id)(mulberry32(5))).toEqual(fn(mulberry32(5)));
		}
	});
});
