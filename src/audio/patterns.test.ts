import { describe, expect, test } from "vitest";
import type { GenreId } from "./genres";
import {
	ambientPattern,
	classicalPattern,
	jazzPattern,
	LOOP_BEATS,
	type MusicEvent,
	mulberry32,
	patternForGenre,
	playbackEvents,
	SCALE,
	technoPattern,
	trumpetDoubling,
	type Voice,
} from "./patterns";

const patternIds: GenreId[] = ["classical", "jazz", "ambient", "techno"];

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

	test("patterns never emit the derived trumpet voice", () => {
		for (const id of patternIds) {
			const events = patternForGenre(id)(mulberry32(3));
			expect(
				events.filter(
					(event) => event.kind === "tone" && event.voice === "trumpet",
				),
			).toEqual([]);
		}
	});
});

function toneEvent(midi: number, voice: Voice, time = 0): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time, velocity: 0.6, voice };
}

describe("trumpetDoubling", () => {
	test("doubles the top note of each stab an octave down", () => {
		const stab: MusicEvent[] = [
			{
				duration: 0.35,
				kind: "tone",
				midi: 83,
				time: 0.5,
				velocity: 0.45,
				voice: "lead",
			},
			{
				duration: 0.35,
				kind: "tone",
				midi: 88,
				time: 0.5,
				velocity: 0.45,
				voice: "lead",
			},
			{
				duration: 0.35,
				kind: "tone",
				midi: 91,
				time: 0.5,
				velocity: 0.45,
				voice: "lead",
			},
		];
		const doubled = trumpetDoubling(stab);
		expect(doubled).toHaveLength(1);
		expect(doubled[0]).toMatchObject({
			duration: 0.35,
			kind: "tone",
			midi: 79,
			time: 0.5,
			velocity: 0.45 * 0.9,
			voice: "trumpet",
		});
	});

	test("emits one monophonic note per stab with the same timing", () => {
		const stabs: MusicEvent[] = [
			toneEvent(83, "lead"),
			{ ...toneEvent(91, "lead"), time: 4.5 },
			{ ...toneEvent(86, "lead"), time: 4.5 },
		];
		const doubled = trumpetDoubling(stabs);
		expect(doubled).toHaveLength(2);
		const tones = doubled.filter((event) => event.kind === "tone");
		expect(tones.map((tone) => tone.midi)).toEqual([71, 79]);
		expect(doubled.map((event) => event.time)).toEqual([0, 4.5]);
	});

	test("ignores bass and non-tone events", () => {
		const events: MusicEvent[] = [
			{
				duration: 0.9,
				kind: "tone",
				midi: 90,
				time: 0.5,
				velocity: 0.6,
				voice: "bass",
			},
			{ kind: "hat", time: 0.5 },
			toneEvent(83, "lead"),
		];
		const doubled = trumpetDoubling(events);
		expect(doubled).toHaveLength(1);
		expect(doubled[0]).toMatchObject({ midi: 71, voice: "trumpet" });
	});

	test("stays silent when there is no comp", () => {
		expect(
			trumpetDoubling([
				{
					duration: 0.9,
					kind: "tone",
					midi: 36,
					time: 0,
					velocity: 0.6,
					voice: "bass",
				},
				{ kind: "hat", time: 1 },
			]),
		).toEqual([]);
	});
});

describe("playbackEvents", () => {
	test("jazz appends the horn doubling to the pattern", () => {
		const comp = [toneEvent(91, "lead")];
		expect(playbackEvents("jazz", comp)).toHaveLength(2);
	});

	test("other genres play the pattern as-is", () => {
		const pattern = [toneEvent(91, "lead")];
		for (const id of ["ambient", "classical", "techno"] as GenreId[]) {
			expect(playbackEvents(id, pattern)).toBe(pattern);
		}
	});
});
