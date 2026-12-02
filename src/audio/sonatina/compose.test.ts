import { describe, expect, test } from "vitest";
import { compositionForGenre } from "../compositions";
import {
	composeSonatina,
	SONATINA_DEFAULT_SEED,
	SONATINA_EXPOSITION_BARS,
	sonatinaBeatsRange,
} from "./compose";

describe("composeSonatina", () => {
	test("is deterministic per seed and varies across seeds", () => {
		expect(composeSonatina(3)).toEqual(composeSonatina(3));
		const pieces = new Set(
			[0, 1, 2, 3, 4, 5, 6, 7].map((seed) =>
				JSON.stringify(composeSonatina(seed).events),
			),
		);
		expect(pieces.size).toBeGreaterThan(1);
	});

	test("backs the sonatina entry with the default seed", () => {
		expect(compositionForGenre("sonatina")).toEqual(
			composeSonatina(SONATINA_DEFAULT_SEED),
		);
	});

	test("varies length within the form's bar math", () => {
		const range = sonatinaBeatsRange();
		expect(range).toEqual({ max: 240, min: 216 });
		const beats = new Set<number>();
		for (let seed = 0; seed < 32; seed += 1) {
			const { beats: pieceBeats } = composeSonatina(seed);
			expect(pieceBeats).toBeGreaterThanOrEqual(range.min);
			expect(pieceBeats).toBeLessThanOrEqual(range.max);
			expect(pieceBeats % 4).toBe(0);
			beats.add(pieceBeats);
		}
		expect(beats.size).toBeGreaterThan(1);
	});

	test("exposition stays fixed while development/coda vary the total", () => {
		expect(SONATINA_EXPOSITION_BARS).toBe(22);
		const totals = new Set<number>();
		for (let seed = 0; seed < 32; seed += 1) {
			const { beats } = composeSonatina(seed);
			totals.add(beats / 4 - SONATINA_EXPOSITION_BARS);
		}
		expect(totals.size).toBeGreaterThan(1);
	});

	test("closes with a solo tonic hold followed only by rest", () => {
		for (let seed = 0; seed < 12; seed += 1) {
			const { beats, events } = composeSonatina(seed);
			expect(events.filter((event) => event.time >= beats - 4)).toHaveLength(0);
			const lead = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead"
					? [{ duration: event.duration, midi: event.midi, time: event.time }]
					: [],
			);
			const holds = lead.filter((note) => note.time >= beats - 8);
			expect(holds).toHaveLength(1);
			expect(holds[0]?.duration).toBeGreaterThanOrEqual(3);
			const bass = events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const lastBass = Math.max(...bass.map((event) => event.time));
			expect(lastBass).toBeLessThan(holds[0]?.time as number);
		}
	});
});
