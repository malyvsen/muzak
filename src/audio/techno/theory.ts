import type { SampleInstrument } from "../samples";
import { pickFrom, type RandomSource } from "../sonatina/rng";

export interface TechnoPalette {
	colour: SampleInstrument | null;
	stab: boolean;
}

export type TechnoSectionName =
	| "intro"
	| "grooveA"
	| "grooveB"
	| "breakdown"
	| "peak"
	| "outro";

export interface TechnoSection {
	bars: number;
	name: TechnoSectionName;
}

export const TECHNO_TEMPO_MIN = 124;
export const TECHNO_TEMPO_MAX = 136;

const TECHNO_FOCUS_LOW = 128;
const TECHNO_FOCUS_HIGH = 132;

// Low E/F/G territory an octave up for audibility: E2/F2/G2 sits in the
// bass sampler range so a sampled-bass colour can double the same root.
const TECHNO_ROOTS = [40, 41, 43] as const;

const TECHNO_COLOURS: readonly SampleInstrument[] = [
	"piano",
	"cello",
	"violin",
	"trumpet",
	"bass",
] as const;

export function pickTempo(random: RandomSource): number {
	if (random() < 0.7) {
		return pickFocusedTempo(random);
	}
	return (
		TECHNO_TEMPO_MIN +
		Math.floor(random() * (TECHNO_TEMPO_MAX - TECHNO_TEMPO_MIN + 1))
	);
}

function pickFocusedTempo(random: RandomSource): number {
	return (
		TECHNO_FOCUS_LOW +
		Math.floor(random() * (TECHNO_FOCUS_HIGH - TECHNO_FOCUS_LOW + 1))
	);
}

export function pickRoot(random: RandomSource): number {
	return pickFrom(random, TECHNO_ROOTS);
}

export function pickPalette(random: RandomSource): TechnoPalette {
	const stab = random() < 0.8;
	if (random() < 0.7) {
		return { colour: null, stab };
	}
	return { colour: pickFrom(random, TECHNO_COLOURS), stab };
}

// Intro drums build in, one or two groove variants, a breakdown dropping
// drums, a peak with everything, a stripped outro, plus a composed tail so
// the reverb rings and a short breath lands before the next track.
// Duration falls out of the section picks: 28–64 bars plus the tail.
export function buildSections(random: RandomSource): TechnoSection[] {
	const sections: TechnoSection[] = [
		{ bars: pickFrom(random, [4, 8]), name: "intro" },
		{ bars: pickFrom(random, [8, 16]), name: "grooveA" },
	];
	if (random() < 0.5) {
		sections.push({ bars: 8, name: "grooveB" });
	}
	sections.push(
		{ bars: pickFrom(random, [4, 8]), name: "breakdown" },
		{ bars: pickFrom(random, [8, 16]), name: "peak" },
		{ bars: pickFrom(random, [4, 8]), name: "outro" },
	);
	return sections;
}

// Trailing silence composed into the piece so the tail rings and a short
// breath lands before the next freshly composed piece starts.
export const TECHNO_TAIL_BEATS = 4;

export function technoBeatsRange(): { max: number; min: number } {
	return { max: 64 * 4 + TECHNO_TAIL_BEATS, min: 28 * 4 + TECHNO_TAIL_BEATS };
}
