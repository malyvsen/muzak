import { describe, expect, test } from "vitest";
import { SAMPLE_RANGES } from "../samples";
import { composeTechno } from "./compose";
import {
	TECHNO_TEMPO_MAX,
	TECHNO_TEMPO_MIN,
	type TechnoPalette,
	technoBeatsRange,
} from "./theory";

const VOICE_RANGE: Record<string, { high: number; low: number }> = {
	// Synth bass rolls root/fifth/octave; sampled bass on pad stays in range.
	bass: { high: 60, low: 28 },
	cello: SAMPLE_RANGES.cello,
	lead: { high: 91, low: 60 },
	pad: SAMPLE_RANGES.bass,
	piano: SAMPLE_RANGES.piano,
	trumpet: SAMPLE_RANGES.trumpet,
	violin: SAMPLE_RANGES.violin,
};

describe("composeTechno", () => {
	test("is deterministic for a fixed seed", () => {
		const first = composeTechno(7);
		const second = composeTechno(7);
		expect(second).toEqual(first);
	});

	test("rolls BPM in a weighted techno range", () => {
		const bpms = Array.from(
			{ length: 60 },
			(_, index) => composeTechno(index + 1).tempo,
		);
		for (const bpm of bpms) {
			expect(bpm).toBeGreaterThanOrEqual(TECHNO_TEMPO_MIN);
			expect(bpm).toBeLessThanOrEqual(TECHNO_TEMPO_MAX);
		}
		const focused = bpms.filter((bpm) => bpm >= 128 && bpm <= 132).length;
		expect(focused / bpms.length).toBeGreaterThan(0.5);
	});

	test("varies length across seeds within a DJ-sensible bound", () => {
		const pieces = Array.from({ length: 20 }, (_, index) =>
			composeTechno(100 + index),
		);
		const beats = new Set(pieces.map((piece) => piece.beats));
		expect(beats.size).toBeGreaterThan(1);
		const range = technoBeatsRange();
		for (const piece of pieces) {
			// Tens of bars at 4 beats each, roughly 1–3 minutes at techno tempo.
			expect(piece.beats % 4).toBe(0);
			expect(piece.beats).toBeGreaterThanOrEqual(range.min);
			expect(piece.beats).toBeLessThanOrEqual(range.max);
			const minutes = piece.beats / piece.tempo;
			expect(minutes).toBeGreaterThan(0.7);
			expect(minutes).toBeLessThan(3.2);
		}
	});

	test("uses a sensible palette: always drums+bass, usually stabs, rarely one colour", () => {
		const pieces = Array.from({ length: 40 }, (_, index) =>
			composeTechno(1000 + index),
		);
		const palettes: TechnoPalette[] = pieces.map((piece) => piece.palette);
		let stabCount = 0;
		let colourCount = 0;
		for (const palette of palettes) {
			if (palette.stab) {
				stabCount += 1;
			}
			if (palette.colour !== null) {
				colourCount += 1;
			}
		}
		for (const piece of pieces) {
			const kinds = new Set(piece.events.map((event) => event.kind));
			expect(kinds.has("kick")).toBe(true);
			const bassNotes = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			expect(bassNotes.length).toBeGreaterThan(0);
		}
		expect(stabCount / pieces.length).toBeGreaterThan(0.6);
		expect(colourCount / pieces.length).toBeLessThan(0.5);
		expect(colourCount).toBeGreaterThan(0);
	});

	test("writes an idiomatic core: four-on-floor, off-beat hats, claps on 2 & 4", () => {
		const piece = composeTechno(42);
		const kicks = piece.events
			.filter((event) => event.kind === "kick")
			.map((event) => event.time)
			.sort((a, b) => a - b);
		for (const time of kicks) {
			expect(Number.isInteger(time)).toBe(true);
		}
		// Four-on-floor outside a drum-free breakdown of at least 4 bars.
		expect(kicks.length).toBeGreaterThan(piece.beats * 0.7);
		let longestGap = 0;
		for (let beat = 0; beat < piece.beats; beat += 4) {
			const window = kicks.filter(
				(time) => time >= beat && time < beat + 4,
			).length;
			if (window === 0) {
				longestGap += 1;
			}
		}
		expect(longestGap).toBeGreaterThanOrEqual(1);
		const hats = piece.events.filter((event) => event.kind === "hat");
		expect(hats.length).toBeGreaterThan(0);
		for (const hat of hats) {
			// Off-beat or 16th fills, never directly on a kick outside fills.
			const phase = hat.time - Math.floor(hat.time);
			expect([0.25, 0.5, 0.75]).toContainEqual(expect.closeTo(phase, 2));
		}
		const claps = piece.events.filter((event) => event.kind === "clap");
		expect(claps.length).toBeGreaterThan(0);
		for (const clap of claps) {
			expect(clap.time % 4 === 1 || clap.time % 4 === 3).toBe(true);
		}
	});

	test("rolls a 16th bassline with accents and sparse minor stabs apart from bass", () => {
		const piece = composeTechno(11);
		const bass = piece.events
			.filter(
				(event): event is Extract<typeof event, { kind: "tone" }> =>
					event.kind === "tone",
			)
			.filter((event) => event.voice === "bass")
			.sort((a, b) => a.time - b.time);
		expect(bass.length).toBeGreaterThan(piece.beats);
		// Some full 4-beat bar holds a complete 16th roll.
		const byBar = new Map<number, number>();
		for (const note of bass) {
			const bar = Math.floor(note.time / 4);
			byBar.set(bar, (byBar.get(bar) ?? 0) + 1);
		}
		expect([...byBar.values()].some((count) => count === 16)).toBe(true);
		const allowed = new Set([piece.root, piece.root + 7, piece.root + 12]);
		for (const note of bass) {
			expect(allowed.has(note.midi)).toBe(true);
		}
		if (piece.palette.stab) {
			const stabs = piece.events
				.filter(
					(event): event is Extract<typeof event, { kind: "tone" }> =>
						event.kind === "tone",
				)
				.filter((event) => event.voice === "lead");
			expect(stabs.length).toBeGreaterThan(0);
			for (const stab of stabs) {
				expect([piece.root + 24, piece.root + 27, piece.root + 31]).toContain(
					stab.midi,
				);
			}
		}
	});

	test("keeps every tone in its voice range with positive duration and velocity", () => {
		for (let seed = 1; seed <= 20; seed += 1) {
			const piece = composeTechno(seed);
			for (const event of piece.events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(piece.beats);
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				if (event.kind === "tone") {
					expect(event.duration).toBeGreaterThan(0);
					const range = VOICE_RANGE[event.voice];
					expect(range, `voice ${event.voice}`).toBeDefined();
					expect(event.midi).toBeGreaterThanOrEqual(range?.low ?? 0);
					expect(event.midi).toBeLessThanOrEqual(range?.high ?? 127);
				}
			}
		}
	});

	test("keeps mono voices strictly increasing for dispatch", () => {
		for (let seed = 1; seed <= 20; seed += 1) {
			const piece = composeTechno(seed);
			for (const key of ["kick", "hat", "clap"] as const) {
				const times = piece.events
					.filter((event) => event.kind === key)
					.map((event) => event.time)
					.sort((a, b) => a - b);
				for (let index = 1; index < times.length; index += 1) {
					expect(times[index]).toBeGreaterThan(times[index - 1] as number);
				}
			}
			const bassTimes = piece.events
				.filter((event) => event.kind === "tone" && event.voice === "bass")
				.map((event) => event.time)
				.sort((a, b) => a - b);
			for (let index = 1; index < bassTimes.length; index += 1) {
				expect(bassTimes[index]).toBeGreaterThan(
					bassTimes[index - 1] as number,
				);
			}
		}
	});

	test("balances bass and stab under kick with palette parity", () => {
		const bassGaps: number[] = [];
		const colourGaps = new Map<string, number[]>();
		for (let seed = 1; seed <= 20; seed += 1) {
			const piece = composeTechno(seed);
			const avg = (
				filter: (event: (typeof piece.events)[number]) => boolean,
			): number => {
				const values = piece.events.flatMap((event) =>
					filter(event) && "velocity" in event ? [event.velocity] : [],
				);
				return values.reduce((sum, value) => sum + value, 0) / values.length;
			};
			const bass = avg(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const stab = avg(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const kick = avg((event) => event.kind === "kick");
			const hat = avg((event) => event.kind === "hat");
			const clap = avg((event) => event.kind === "clap");
			// Effective: synth bass (-10) vs kick (-6), stab (-12) vs kick (-6).
			// Humanize jitter averages out over many notes.
			const bassGap = -4 + 20 * Math.log10(bass / kick);
			const stabGap = -6 + 20 * Math.log10(stab / kick);
			expect(bassGap).toBeGreaterThanOrEqual(-7);
			expect(bassGap).toBeLessThanOrEqual(-2.5);
			if (!Number.isNaN(stabGap)) {
				expect(stabGap).toBeGreaterThanOrEqual(-11);
				expect(stabGap).toBeLessThanOrEqual(-7);
			}
			// Drums forward: kick ref near 1, hats/claps audible.
			expect(kick).toBeGreaterThan(0.8);
			expect(hat).toBeGreaterThan(0.5);
			expect(clap).toBeGreaterThan(0.6);
			bassGaps.push(bassGap);
			if (piece.palette.colour !== null) {
				const colourEvents = piece.events.filter(
					(event): event is Extract<typeof event, { kind: "tone" }> =>
						event.kind === "tone" &&
						(event.voice === "cello" ||
							event.voice === "piano" ||
							event.voice === "violin" ||
							event.voice === "trumpet" ||
							event.voice === "pad"),
				);
				if (colourEvents.length > 0) {
					const colourAvg =
						colourEvents.reduce((sum, event) => sum + event.velocity, 0) /
						colourEvents.length;
					// Sampler bases: piano -15 (with trim), cello -8, violin -6,
					// trumpet -5, pad (bass) -6. Normalized to ~-10 under kick.
					const base =
						piece.palette.colour === "piano"
							? -15
							: piece.palette.colour === "cello"
								? -8
								: piece.palette.colour === "violin"
									? -6
									: piece.palette.colour === "trumpet"
										? -5
										: -6;
					const gap = base + 6 + 20 * Math.log10(colourAvg / kick);
					expect(gap).toBeGreaterThanOrEqual(-12);
					expect(gap).toBeLessThanOrEqual(-8);
					const list = colourGaps.get(piece.palette.colour) ?? [];
					list.push(gap);
					colourGaps.set(piece.palette.colour, list);
				}
			}
		}
		expect(Math.max(...bassGaps) - Math.min(...bassGaps)).toBeGreaterThan(0.2);
		// Palette no longer jumps the mix: every colour sits in the same window.
		const means = [...colourGaps.values()].map(
			(gaps) => gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length,
		);
		if (means.length > 1) {
			expect(Math.max(...means) - Math.min(...means)).toBeLessThan(3);
		}
	});
});
