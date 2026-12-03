import { describe, expect, test } from "vitest";
import { composeAmbientPiece } from "./ambient/compose";
import {
	TEMPO_MAX as AMBIENT_TEMPO_MAX,
	TEMPO_MIN as AMBIENT_TEMPO_MIN,
	ambientBeatsRange,
} from "./ambient/theory";
import {
	CAROL_TEMPO_MAX,
	CAROL_TEMPO_MIN,
	carolBeatsRange,
} from "./carol/theory";
import {
	type Composition,
	compositionForGenre,
	type MusicEvent,
	orderEventsByTime,
	type TempoPoint,
	tempoAtBeat,
} from "./compositions";
import { expectDispatchedInOrder, recordDispatch } from "./fakeTone";
import type { GenreId } from "./genres";
import { composeJazz } from "./jazz/compose";
import { JAZZ_TEMPO_MAX, JAZZ_TEMPO_MIN, jazzBeatsRange } from "./jazz/theory";
import {
	NOCTURNE_TEMPO_MAX,
	NOCTURNE_TEMPO_MIN,
	nocturneBeatsRange,
} from "./nocturne/theory";
import { POP_TEMPO_MAX, POP_TEMPO_MIN, popBeatsRange } from "./pop/theory";
import { coverageGaps, SAMPLE_MAPS, SAMPLE_RANGES } from "./samples";
import {
	composeSonatina,
	SONATINA_EXPOSITION_BARS,
	sonatinaBeatsRange,
} from "./sonatina/compose";
import {
	diatonicTriadForTonic,
	SONATINA_TEMPO_MAX,
	SONATINA_TEMPO_MIN,
} from "./sonatina/theory";
import {
	TECHNO_TEMPO_MAX,
	TECHNO_TEMPO_MIN,
	technoBeatsRange,
} from "./techno/theory";

const allIds: GenreId[] = [
	"sonatina",
	"nocturne",
	"carol",
	"ambient",
	"jazz",
	"pop",
	"techno",
];

const expectedVoices: Record<GenreId, readonly string[] | null> = {
	sonatina: ["bass", "lead"],
	nocturne: ["bass", "lead"],
	carol: ["bass", "lead"],
	ambient: ["lead", "pad"],
	jazz: ["bass", "lead", "trumpet"],
	pop: ["bass", "lead", "pad"],
	// Techno voices vary per piece: always synth bass, usually synth stabs,
	// occasionally one sampled colour. Covered by the techno test below.
	techno: null,
};

const CONTRACT: Record<
	GenreId,
	{
		barAligned: boolean;
		beatsRange: () => { max: number; min: number };
		tempoMax: number;
		tempoMin: number;
	}
> = {
	sonatina: {
		barAligned: false,
		beatsRange: sonatinaBeatsRange,
		tempoMax: SONATINA_TEMPO_MAX,
		tempoMin: SONATINA_TEMPO_MIN,
	},
	nocturne: {
		barAligned: true,
		beatsRange: nocturneBeatsRange,
		tempoMax: NOCTURNE_TEMPO_MAX,
		tempoMin: NOCTURNE_TEMPO_MIN,
	},
	carol: {
		barAligned: true,
		beatsRange: carolBeatsRange,
		tempoMax: CAROL_TEMPO_MAX,
		tempoMin: CAROL_TEMPO_MIN,
	},
	ambient: {
		barAligned: false,
		beatsRange: ambientBeatsRange,
		tempoMax: AMBIENT_TEMPO_MAX,
		tempoMin: AMBIENT_TEMPO_MIN,
	},
	jazz: {
		barAligned: true,
		beatsRange: jazzBeatsRange,
		tempoMax: JAZZ_TEMPO_MAX,
		tempoMin: JAZZ_TEMPO_MIN,
	},
	pop: {
		barAligned: true,
		beatsRange: popBeatsRange,
		tempoMax: POP_TEMPO_MAX,
		tempoMin: POP_TEMPO_MIN,
	},
	techno: {
		barAligned: true,
		beatsRange: technoBeatsRange,
		tempoMax: TECHNO_TEMPO_MAX,
		tempoMin: TECHNO_TEMPO_MIN,
	},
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

function averageVelocity(values: readonly number[]): number {
	return values.reduce((sum, value) => sum + value, 0) / values.length;
}

describe("compositions", () => {
	test.each(allIds)("%s is a non-empty loop with bounded events", (id) => {
		const { beats, events } = compositionForGenre(id);
		expect(events.length).toBeGreaterThan(0);
		const contract = CONTRACT[id];
		const range = contract.beatsRange();
		if (contract.barAligned) {
			expect(beats % 4).toBe(0);
		}
		expect(beats).toBeGreaterThanOrEqual(range.min);
		expect(beats).toBeLessThanOrEqual(range.max);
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

	test.each(allIds)("%s carries its tempo", (id) => {
		const { tempo } = compositionForGenre(id);
		const contract = CONTRACT[id];
		expect(tempo).toBeGreaterThanOrEqual(contract.tempoMin);
		expect(tempo).toBeLessThanOrEqual(contract.tempoMax);
	});

	test.each(allIds)("%s exercises its own voices", (id) => {
		const expected = expectedVoices[id];
		// Techno palettes vary per piece; the techno test below covers them.
		if (expected === null) {
			return;
		}
		const { events } = compositionForGenre(id);
		const voices = new Set<string>();
		for (const event of events) {
			if (event.kind === "tone") {
				voices.add(event.voice);
			}
		}
		if (id === "pop") {
			// Pop always carries its song voices and may add the bridge/final
			// counter-voice; the pop suite pins the counter to bridge/final.
			expect(voices.has("bass")).toBe(true);
			expect(voices.has("lead")).toBe(true);
			expect(voices.has("pad")).toBe(true);
			for (const voice of voices) {
				expect(["bass", "lead", "pad", "trumpet"]).toContain(voice);
			}
			return;
		}
		expect([...voices].sort()).toEqual([...expected].sort());
	});

	test.each(allIds)("%s dispatches in order and covers every event", (id) => {
		const { events } = compositionForGenre(id);
		const seen = recordDispatch(events, 100, 0.5);
		expect(seen).toHaveLength(events.length);
		expectDispatchedInOrder(seen);
	});

	test("techno composes variable-length pieces with idiomatic drums", () => {
		const beats = new Set<number>();
		const range = technoBeatsRange();
		for (let call = 0; call < 20; call += 1) {
			const piece = compositionForGenre("techno");
			expect(piece.events.length).toBeGreaterThan(0);
			expect(piece.beats % 4).toBe(0);
			expect(piece.beats).toBeGreaterThanOrEqual(range.min);
			expect(piece.beats).toBeLessThanOrEqual(range.max);
			expect(piece.tempo).toBeGreaterThanOrEqual(TECHNO_TEMPO_MIN);
			expect(piece.tempo).toBeLessThanOrEqual(TECHNO_TEMPO_MAX);
			beats.add(piece.beats);
			const kinds = new Set(piece.events.map((event) => event.kind));
			expect(kinds.has("kick")).toBe(true);
			expect(kinds.has("hat")).toBe(true);
			expect(kinds.has("clap")).toBe(true);
			const bass = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			expect(bass.length).toBeGreaterThan(0);
			const voices = new Set<string>();
			for (const event of piece.events) {
				if (event.kind === "tone") {
					voices.add(event.voice);
				}
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(piece.beats);
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				if (event.kind === "tone") {
					expect(event.duration).toBeGreaterThan(0);
				}
			}
			expect(voices.has("bass")).toBe(true);
		}
		expect(beats.size).toBeGreaterThan(1);
	});

	test("jazz pieces vary in length but stay on the barline", () => {
		const beatsSet = new Set<number>();
		const range = jazzBeatsRange();
		for (let seed = 1; seed <= 20; seed += 1) {
			const piece = composeJazz(seed);
			expect(piece.events.length).toBeGreaterThan(0);
			expect(piece.beats % 4).toBe(0);
			expect(piece.beats).toBeGreaterThanOrEqual(range.min);
			expect(piece.beats).toBeLessThanOrEqual(range.max);
			beatsSet.add(piece.beats);
			for (const event of piece.events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(piece.beats);
			}
		}
		expect(beatsSet.size).toBeGreaterThan(1);
	});

	test("jazz keeps tempo and registers in range", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composeJazz(seed);
			expect(piece.tempo).toBeGreaterThanOrEqual(JAZZ_TEMPO_MIN);
			expect(piece.tempo).toBeLessThanOrEqual(JAZZ_TEMPO_MAX);
			for (const event of piece.events) {
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				if (event.kind !== "tone") {
					continue;
				}
				expect(event.duration).toBeGreaterThan(0);
				if (event.voice === "bass") {
					expect(event.midi).toBeGreaterThanOrEqual(29);
					expect(event.midi).toBeLessThanOrEqual(48);
				}
				if (event.voice === "lead") {
					expect(event.midi).toBeGreaterThanOrEqual(60);
					expect(event.midi).toBeLessThanOrEqual(72);
				}
				if (event.voice === "trumpet") {
					expect(event.midi).toBeGreaterThanOrEqual(69);
					expect(event.midi).toBeLessThanOrEqual(84);
				}
			}
		}
	});

	test("jazz ends with a sustained hit plus trailing silence", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composeJazz(seed);
			const maxTime = Math.max(...piece.events.map((event) => event.time));
			expect(maxTime).toBeLessThan(piece.beats);
			expect(piece.beats - maxTime).toBeGreaterThanOrEqual(2);
		}
	});

	test("jazz balances bass under trumpet with audible ride", () => {
		const gaps: number[] = [];
		for (let seed = 1; seed <= 20; seed += 1) {
			const piece = composeJazz(seed);
			const avg = (filter: (event: MusicEvent) => boolean): number =>
				averageVelocity(
					piece.events.flatMap((event) =>
						filter(event) && "velocity" in event ? [event.velocity] : [],
					),
				);
			const bass = avg(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const comp = avg(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const trumpet = avg(
				(event) => event.kind === "tone" && event.voice === "trumpet",
			);
			const kick = avg((event) => event.kind === "kick");
			const hat = avg((event) => event.kind === "hat");
			const clap = avg((event) => event.kind === "clap");
			// Effective: bass (-6) vs trumpet (-5), comp (-10-2 trim).
			const bassGap = -1 + 20 * Math.log10(bass / trumpet);
			const compGap = -7 + 20 * Math.log10(comp / trumpet);
			expect(bassGap).toBeGreaterThanOrEqual(-7);
			expect(bassGap).toBeLessThanOrEqual(-2.5);
			expect(compGap).toBeGreaterThanOrEqual(-11);
			expect(compGap).toBeLessThanOrEqual(-7);
			// Ride audible, kick feathered back under hats.
			expect(hat).toBeGreaterThan(0.3);
			expect(kick).toBeLessThan(0.4);
			expect(clap).toBeGreaterThan(0.3);
			gaps.push(bassGap);
		}
		expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.2);
	});

	test("pop writes a fresh variable-length song per call", () => {
		const range = popBeatsRange();
		const beats = Array.from(
			{ length: 8 },
			() => compositionForGenre("pop").beats,
		);
		for (const value of beats) {
			expect(value % 4).toBe(0);
			expect(value).toBeGreaterThanOrEqual(range.min);
			expect(value).toBeLessThanOrEqual(range.max);
		}
		expect(new Set(beats).size).toBeGreaterThan(1);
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

const ambientSeeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function ambientPieces(): Composition[] {
	return ambientSeeds.map((seed) => composeAmbientPiece(seed));
}

describe("generative ambient piece", () => {
	test("varies beats across seeds instead of a preset loop", () => {
		const pieces = ambientPieces();
		const beats = pieces.map((piece) => piece.beats);
		const range = ambientBeatsRange();
		expect(new Set(beats).size).toBeGreaterThanOrEqual(3);
		for (const piece of pieces) {
			expect(piece.beats).toBeGreaterThanOrEqual(range.min);
			expect(piece.beats).toBeLessThanOrEqual(range.max);
		}
	});

	test("replays the same piece for the same seed", () => {
		const first = composeAmbientPiece(42);
		const second = composeAmbientPiece(42);
		expect(second).toEqual(first);
	});

	test("satisfies the event contract and stays in sampled ranges", () => {
		for (const piece of ambientPieces()) {
			expect(piece.events.length).toBeGreaterThan(0);
			expect(piece.tempo).toBeGreaterThanOrEqual(AMBIENT_TEMPO_MIN);
			expect(piece.tempo).toBeLessThanOrEqual(AMBIENT_TEMPO_MAX);
			for (const event of piece.events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(piece.beats);
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				expect(event.kind).toBe("tone");
				if (event.kind === "tone") {
					expect(event.duration).toBeGreaterThan(0);
					expect(event.midi).toBeGreaterThanOrEqual(36);
					expect(event.midi).toBeLessThanOrEqual(91);
					expect(["lead", "pad"]).toContain(event.voice);
				}
			}
		}
	});

	test("exercises lead droplets over pads", () => {
		for (const piece of ambientPieces()) {
			const voices = new Set(
				piece.events
					.filter((event) => event.kind === "tone")
					.map((event) => event.voice),
			);
			expect([...voices].sort()).toEqual(["lead", "pad"]);
		}
	});

	test("stays sparse and ends with a silent breath", () => {
		for (const piece of ambientPieces()) {
			const leads = piece.events
				.filter((event) => event.kind === "tone" && event.voice === "lead")
				.map((event) => event.time)
				.sort((a, b) => a - b);
			expect(leads.length).toBeGreaterThan(0);
			for (let i = 1; i < leads.length; i += 1) {
				expect(
					(leads[i] as number) - (leads[i - 1] as number),
				).toBeGreaterThanOrEqual(2);
			}
			for (const event of piece.events) {
				expect(event.time).toBeLessThan(piece.beats - 2);
				expect(event.velocity).toBeLessThanOrEqual(0.5);
			}
		}
	});

	test("dispatches in order and covers every event", () => {
		for (const piece of ambientPieces()) {
			const seen = recordDispatch(piece.events, 100, 0.5);
			expect(seen).toHaveLength(piece.events.length);
			expectDispatchedInOrder(seen);
		}
	});

	test("droplets sit above pads with per-piece lift variance", () => {
		const gaps = ambientPieces().map((piece) => {
			const effective = piece.events.flatMap((event) => {
				if (event.kind !== "tone") {
					return [];
				}
				if (event.voice === "lead") {
					// Droplets through piano (-10).
					return [{ gap: true, level: -10 + 20 * Math.log10(event.velocity) }];
				}
				// Pads: low to cello (-8), high to violin (-6), mid to wash (-9).
				const base = event.midi <= 60 ? -8 : event.midi >= 72 ? -6 : -9;
				return [{ gap: false, level: base + 20 * Math.log10(event.velocity) }];
			});
			const lead = averageVelocity(
				effective.filter((entry) => entry.gap).map((entry) => entry.level),
			);
			const pad = averageVelocity(
				effective.filter((entry) => !entry.gap).map((entry) => entry.level),
			);
			const gap = lead - pad;
			expect(gap).toBeGreaterThanOrEqual(0.5);
			expect(gap).toBeLessThanOrEqual(5);
			return gap;
		});
		expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.2);
	});
});

describe("tempo map", () => {
	function mapped(tempo: number, tempoMap: TempoPoint[]): Composition {
		return { beats: 16, events: [], tempo, tempoMap };
	}

	test("absent map reads back the nominal tempo", () => {
		const piece: Composition = { beats: 8, events: [], tempo: 120 };
		expect(tempoAtBeat(piece, 0)).toBe(120);
		expect(tempoAtBeat(piece, 3.5)).toBe(120);
		expect(tempoAtBeat(piece, 100)).toBe(120);
	});

	test("hits map points exactly and midpoints linearly", () => {
		const piece = mapped(100, [
			{ beat: 0, tempo: 100 },
			{ beat: 8, tempo: 120 },
			{ beat: 16, tempo: 80 },
		]);
		expect(tempoAtBeat(piece, 0)).toBe(100);
		expect(tempoAtBeat(piece, 8)).toBe(120);
		expect(tempoAtBeat(piece, 16)).toBe(80);
		expect(tempoAtBeat(piece, 4)).toBeCloseTo(110, 10);
		expect(tempoAtBeat(piece, 12)).toBeCloseTo(100, 10);
	});

	test("clamps past the ends", () => {
		const piece = mapped(100, [
			{ beat: 0, tempo: 100 },
			{ beat: 8, tempo: 120 },
		]);
		expect(tempoAtBeat(piece, -2)).toBe(100);
		expect(tempoAtBeat(piece, 100)).toBe(120);
	});

	test("composed maps validate from the nominal tempo", () => {
		for (const id of allIds) {
			const piece = compositionForGenre(id);
			expect(() => {
				expect(tempoAtBeat(piece, 0)).toBe(piece.tempo);
				for (let beat = 0; beat <= piece.beats; beat += 1) {
					tempoAtBeat(piece, beat);
				}
			}).not.toThrow();
		}
	});

	test("malformed maps throw", () => {
		expect(() => tempoAtBeat(mapped(100, []), 0)).toThrow();
		expect(() =>
			tempoAtBeat(mapped(100, [{ beat: 2, tempo: 100 }]), 0),
		).toThrow();
		expect(() =>
			tempoAtBeat(
				mapped(100, [
					{ beat: 0, tempo: 110 },
					{ beat: 8, tempo: 120 },
				]),
				0,
			),
		).toThrow();
		expect(() =>
			tempoAtBeat(
				mapped(100, [
					{ beat: 0, tempo: 100 },
					{ beat: 8, tempo: 120 },
					{ beat: 8, tempo: 110 },
				]),
				4,
			),
		).toThrow();
		expect(() =>
			tempoAtBeat(
				mapped(100, [
					{ beat: 0, tempo: 100 },
					{ beat: 8, tempo: 0 },
				]),
				4,
			),
		).toThrow();
		expect(() =>
			tempoAtBeat(mapped(100, [{ beat: 0, tempo: 100 }]), Number.NaN),
		).toThrow();
	});
});
