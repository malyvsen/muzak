import { describe, expect, test } from "vitest";
import { compositionForGenre } from "./compositions";
import { expectDispatchedInOrder, recordDispatch } from "./fakeTone";
import type { GenreId } from "./genres";

const ids: GenreId[] = [
	"sonatina",
	"nocturne",
	"jazz",
	"ambient",
	"techno",
	"pop",
];

const expectedVoices: Record<GenreId, string[]> = {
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
		const voices = new Set<string>();
		for (const event of events) {
			if (event.kind === "tone") {
				voices.add(event.voice);
			}
		}
		expect([...voices].sort()).toEqual([...expectedVoices[id]].sort());
	});

	test.each(ids)("%s dispatches in order and covers every event", (id) => {
		const { events } = compositionForGenre(id);
		const seen = recordDispatch(events, 100, 0.5);
		expect(seen).toHaveLength(events.length);
		expectDispatchedInOrder(seen);
	});
});
