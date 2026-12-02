import { describe, expect, test } from "vitest";
import {
	compositionForGenre,
	type MusicEvent,
	orderEventsByTime,
} from "./compositions";
import { expectDispatchedInOrder, recordDispatch } from "./fakeTone";
import { type GenreId, genreById } from "./genres";
import {
	NOCTURNE_TEMPO_MAX,
	NOCTURNE_TEMPO_MIN,
	nocturneBeatsRange,
} from "./nocturne/theory";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "./samples";
import {
	composeSonatina,
	SONATINA_EXPOSITION_BARS,
	sonatinaBeatsRange,
} from "./sonatina/compose";
import { diatonicTriadForTonic } from "./sonatina/theory";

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

const SONATINA_SEEDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

function toneEvents(
	events: readonly MusicEvent[],
	voice: string,
): {
	midi: number;
	time: number;
}[] {
	return events.flatMap((event) =>
		event.kind === "tone" && event.voice === voice
			? [{ midi: event.midi, time: event.time }]
			: [],
	);
}

function toneAt(
	events: readonly MusicEvent[],
	time: number,
	voice: string,
): number {
	const found = events.find(
		(event) =>
			event.kind === "tone" && event.time === time && event.voice === voice,
	);
	if (found?.kind !== "tone") {
		throw new Error(`No ${voice} tone at beat ${time}`);
	}
	return found.midi;
}

function lastLeadBefore(events: readonly MusicEvent[], before: number): number {
	const notes = toneEvents(events, "lead").filter((note) => note.time < before);
	const last = notes[notes.length - 1];
	if (last === undefined) {
		throw new Error(`No lead tone before beat ${before}`);
	}
	return last.midi;
}

describe("compositions", () => {
	test.each(ids)("%s is a non-empty loop with bounded events", (id) => {
		const { beats, events } = compositionForGenre(id);
		expect(events.length).toBeGreaterThan(0);
		if (id === "sonatina") {
			const range = sonatinaBeatsRange();
			expect(beats).toBeGreaterThanOrEqual(range.min);
			expect(beats).toBeLessThanOrEqual(range.max);
		} else if (id === "nocturne") {
			const range = nocturneBeatsRange();
			expect(beats % 4).toBe(0);
			expect(beats).toBeGreaterThanOrEqual(range.min);
			expect(beats).toBeLessThanOrEqual(range.max);
		} else {
			expect(beats).toBe(16);
		}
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

	test.each(ids)("%s carries its tempo", (id) => {
		const { tempo } = compositionForGenre(id);
		if (id === "nocturne") {
			expect(tempo).toBeGreaterThanOrEqual(NOCTURNE_TEMPO_MIN);
			expect(tempo).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX);
		} else {
			expect(tempo).toBe(genreById(id).bpm);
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

describe("generative sonatina", () => {
	test.each(SONATINA_SEEDS)(
		"seed %i stays in bounds with valid dynamics",
		(seed) => {
			const { beats, events } = composeSonatina(seed);
			const range = sonatinaBeatsRange();
			expect(beats).toBeGreaterThanOrEqual(range.min);
			expect(beats).toBeLessThanOrEqual(range.max);
			expect(events.length).toBeGreaterThan(0);
			for (const event of events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(beats);
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				if (event.kind === "tone") {
					expect(event.duration).toBeGreaterThan(0);
				}
			}
		},
	);

	test.each(SONATINA_SEEDS)("seed %i keeps mono voices in order", (seed) => {
		const { events } = composeSonatina(seed);
		const ordered = orderEventsByTime(events);
		expect(ordered).toHaveLength(events.length);
		const byVoice = new Map<string, number[]>();
		for (const event of ordered) {
			const key = event.kind === "tone" ? event.voice : event.kind;
			byVoice.set(key, [...(byVoice.get(key) ?? []), event.time]);
		}
		for (const times of byVoice.values()) {
			for (let index = 1; index < times.length; index += 1) {
				expect(times[index] as number).toBeGreaterThan(
					times[index - 1] as number,
				);
			}
		}
	});

	test.each(SONATINA_SEEDS)(
		"seed %i stays in sampled ranges with no coverage gap",
		(seed) => {
			const { events } = composeSonatina(seed);
			for (const event of events) {
				if (event.kind !== "tone") {
					continue;
				}
				if (event.voice === "lead") {
					expect(event.midi).toBeGreaterThanOrEqual(SAMPLE_RANGES.violin.low);
					expect(event.midi).toBeLessThanOrEqual(SAMPLE_RANGES.violin.high);
					expect(
						coverageGaps(SAMPLE_MAPS.violin, event.midi, event.midi),
					).toEqual([]);
				} else {
					expect(event.midi).toBeGreaterThanOrEqual(SAMPLE_RANGES.piano.low);
					expect(event.midi).toBeLessThanOrEqual(SAMPLE_RANGES.piano.high);
					expect(
						coverageGaps(SAMPLE_MAPS.piano, event.midi, event.midi),
					).toEqual([]);
				}
			}
		},
	);

	test.each(SONATINA_SEEDS)(
		"seed %i walks the violin under an octave",
		(seed) => {
			const { events } = composeSonatina(seed);
			const lead = toneEvents(events, "lead").sort((a, b) => a.time - b.time);
			for (let index = 1; index < lead.length; index += 1) {
				expect(
					Math.abs(
						(lead[index] as { midi: number }).midi -
							(lead[index - 1] as { midi: number }).midi,
					),
				).toBeLessThan(12);
			}
		},
	);

	test.each(SONATINA_SEEDS)(
		"seed %i closes the exposition on the dominant",
		(seed) => {
			const { events } = composeSonatina(seed);
			const tonicPc = toneAt(events, 0, "bass") % 12;
			const dominantPc = (tonicPc + 7) % 12;
			const expoClose = SONATINA_EXPOSITION_BARS - 1;
			expect(toneAt(events, expoClose * 4, "bass") % 12).toBe(dominantPc);
			const dominantTonic = diatonicTriadForTonic(dominantPc, 1);
			const closeTones = [
				dominantTonic.rootPc,
				dominantTonic.thirdPc,
				dominantTonic.fifthPc,
			];
			expect(closeTones).toContain(
				lastLeadBefore(events, SONATINA_EXPOSITION_BARS * 4) % 12,
			);
		},
	);

	test.each(SONATINA_SEEDS)("seed %i ends the piece on the tonic", (seed) => {
		const { beats, events } = composeSonatina(seed);
		const tonicPc = toneAt(events, 0, "bass") % 12;
		const lead = toneEvents(events, "lead").sort((a, b) => a.time - b.time);
		const last = lead[lead.length - 1] as { midi: number; time: number };
		expect(last.midi % 12).toBe(tonicPc);
		expect(beats - last.time).toBeGreaterThanOrEqual(4);
	});
});
