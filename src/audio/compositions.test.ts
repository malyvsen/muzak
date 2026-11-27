import { describe, expect, test } from "vitest";
import {
	compositionForGenre,
	type MusicEvent,
	orderEventsByTime,
	type Voice,
} from "./compositions";
import type { GenreId } from "./genres";

const ids: GenreId[] = [
	"sonatina",
	"nocturne",
	"jazz",
	"ambient",
	"techno",
	"pop",
];

const expectedVoices: Record<GenreId, Voice[]> = {
	sonatina: ["bass", "lead"],
	nocturne: ["bass", "lead"],
	jazz: ["bass", "lead", "trumpet"],
	ambient: ["lead", "pad"],
	techno: ["bass", "lead"],
	pop: ["bass", "lead", "pad"],
};

describe("compositions", () => {
	test.each(ids)("%s is a non-empty loop with bounded events", (id) => {
		const { beats, events } = compositionForGenre(id);
		expect(events.length).toBeGreaterThan(0);
		expect(beats).toBe(id === "sonatina" ? 32 : 16);
		for (const event of events) {
			expect(event.time).toBeGreaterThanOrEqual(0);
			expect(event.time).toBeLessThan(beats);
			expect(event.velocity).toBeGreaterThan(0);
			expect(event.velocity).toBeLessThanOrEqual(1);
			if (event.kind === "tone") {
				expect(event.duration).toBeGreaterThan(0);
			}
		}
	});

	test.each(ids)("%s exercises its own voices", (id) => {
		const { events } = compositionForGenre(id);
		const voices = new Set(
			events
				.filter((event) => event.kind === "tone")
				.map((event) => (event as Extract<MusicEvent, { kind: "tone" }>).voice),
		);
		expect([...voices].sort()).toEqual(expectedVoices[id]);
	});

	test.each(ids)("%s dispatches in order and covers every event", (id) => {
		const { events } = compositionForGenre(id);
		const spb = 0.5;
		const base = 100;
		const seen: { event: MusicEvent; time: number }[] = [];
		for (const event of orderEventsByTime(events)) {
			const time = base + event.time * spb;
			seen.push({ event, time });
		}
		expect(seen).toHaveLength(events.length);
		const times = seen.map((entry) => entry.time);
		expect(times).toEqual([...times].sort((a, b) => a - b));
		const byVoice = new Map<string, number[]>();
		for (const entry of seen) {
			const key =
				entry.event.kind === "tone"
					? `tone:${entry.event.voice}`
					: entry.event.kind;
			const group = byVoice.get(key) ?? [];
			group.push(entry.time);
			byVoice.set(key, group);
		}
		for (const group of byVoice.values()) {
			expect(group).toEqual([...group].sort((a, b) => a - b));
		}
	});
});
