import { pickFrom, type RandomSource } from "../sonatina/rng";

export type ChordQuality = "dom7" | "maj7" | "min7";

export interface ChordSymbol {
	quality: ChordQuality;
	root: number;
}

type FormName = "aaba32" | "blues12" | "sixteen";

interface JazzForm {
	bars: ChordSymbol[];
	name: FormName;
}

// Head in, 1–2 solo choruses, head out: 3–4 choruses over the form.
const MIN_CHORUSES = 3;
const MAX_CHORUSES = 4;
const INTRO_BARS = 4;
const ENDING_BARS = 2;

export interface JazzArrangement {
	bars: ChordSymbol[];
	chorusCount: number;
	formLength: number;
	introBars: number;
}

// Medium swing keeps pizz bass articulate and trumpet releases ringing.
export const JAZZ_TEMPO_MIN = 108;
export const JAZZ_TEMPO_MAX = 176;

const HORN_FRIENDLY_TONICS = [0, 2, 3, 5, 7, 10] as const;

export function pickTempo(rng: RandomSource): number {
	return (
		JAZZ_TEMPO_MIN + Math.floor(rng() * (JAZZ_TEMPO_MAX - JAZZ_TEMPO_MIN + 1))
	);
}

export function pickTonic(rng: RandomSource): number {
	return pickFrom(rng, HORN_FRIENDLY_TONICS);
}

function buildForm(rng: RandomSource, tonic: number): JazzForm {
	const names: FormName[] = ["blues12", "sixteen", "aaba32"];
	const name = pickFrom(rng, names);
	if (name === "blues12") {
		return { bars: bluesBars(tonic), name };
	}
	if (name === "sixteen") {
		return { bars: sixteenBars(tonic), name };
	}
	return { bars: aabaBars(tonic), name };
}

// Full bar plan: optional intro, head + solo choruses over the form, and a
// V–I tag. Piece length falls out of the arrangement, not the other way.
export function buildArrangement(
	rng: RandomSource,
	tonic: number,
): JazzArrangement {
	const form = buildForm(rng, tonic);
	const introBars = rng() < 0.5 ? 0 : INTRO_BARS;
	const soloChoruses = rng() < 0.5 ? 1 : 2;
	const chorusCount = 2 + soloChoruses;
	const one = form.bars[0];
	if (one === undefined) {
		throw new Error("Jazz form has no bars");
	}
	const bars: ChordSymbol[] = [
		...intro(tonic).slice(0, introBars),
		...repeat(form.bars, chorusCount),
		...ending(tonic, one),
	];
	return {
		bars,
		chorusCount,
		formLength: form.bars.length,
		introBars,
	};
}

export function jazzBeatsRange(): { max: number; min: number } {
	const formLengths = [
		bluesBars(0).length,
		sixteenBars(0).length,
		aabaBars(0).length,
	];
	const shortest = Math.min(...formLengths);
	const longest = Math.max(...formLengths);
	const minBars = MIN_CHORUSES * shortest + ENDING_BARS;
	const maxBars = INTRO_BARS + MAX_CHORUSES * longest + ENDING_BARS;
	return { max: maxBars * 4, min: minBars * 4 };
}

function repeat(bars: ChordSymbol[], times: number): ChordSymbol[] {
	const out: ChordSymbol[] = [];
	for (let i = 0; i < times; i += 1) {
		out.push(...bars);
	}
	return out;
}

function intro(tonic: number): ChordSymbol[] {
	return [
		{ quality: "maj7", root: tonic },
		{ quality: "min7", root: (tonic + 9) % 12 },
		{ quality: "min7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
	];
}

function ending(tonic: number, one: ChordSymbol): ChordSymbol[] {
	return [{ quality: "dom7", root: (tonic + 7) % 12 }, { ...one }];
}

export function chordToneSemitones(quality: ChordQuality): readonly number[] {
	if (quality === "maj7") {
		return [0, 4, 7, 11];
	}
	if (quality === "min7") {
		return [0, 3, 7, 10];
	}
	return [0, 4, 7, 10];
}

// Swing as composed offsets (late off-beat eighths, roughly triplet 2:1):
// the engine schedules in absolute seconds, so transport swing would not
// apply.
const SWING_OFFSET = 1 / 6;

export function swingTime(time: number): number {
	const doubled = time * 2;
	const nearest = Math.round(doubled);
	if (Math.abs(doubled - nearest) > 1e-9) {
		return time;
	}
	return nearest % 2 === 1 ? time + SWING_OFFSET : time;
}

// Closest MIDI with the pitch class to `near`, folded into [low, high].
// Every range below spans at least an octave, so every class fits.
export function nearestMidiWithPc(
	pitchClass: number,
	near: number,
	low: number,
	high: number,
): number {
	let best = low + ((((pitchClass - low) % 12) + 12) % 12);
	let bestDistance = Math.abs(best - near);
	for (let midi = best + 12; midi <= high; midi += 12) {
		const distance = Math.abs(midi - near);
		if (distance < bestDistance) {
			best = midi;
			bestDistance = distance;
		}
	}
	for (let midi = best - 12; midi >= low; midi -= 12) {
		const distance = Math.abs(midi - near);
		if (distance < bestDistance) {
			best = midi;
			bestDistance = distance;
		}
	}
	return best;
}

function bluesBars(tonic: number): ChordSymbol[] {
	const one = { quality: "dom7", root: tonic } as const;
	const four = {
		quality: "dom7",
		root: (tonic + 5) % 12,
	} as const;
	const five = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	} as const;
	const two = {
		quality: "min7",
		root: (tonic + 2) % 12,
	} as const;
	return [
		{ ...one },
		{ ...four },
		{ ...one },
		{ ...one },
		{ ...four },
		{ ...four },
		{ ...one },
		{ ...two },
		{ ...five },
		{ ...four },
		{ ...one },
		{ ...five },
	];
}

function sixteenBars(tonic: number): ChordSymbol[] {
	const one: ChordSymbol = { quality: "maj7", root: tonic };
	const six: ChordSymbol = {
		quality: "min7",
		root: (tonic + 9) % 12,
	};
	const two: ChordSymbol = {
		quality: "min7",
		root: (tonic + 2) % 12,
	};
	const five: ChordSymbol = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	};
	const four: ChordSymbol = {
		quality: "maj7",
		root: (tonic + 5) % 12,
	};
	return [
		one,
		six,
		two,
		five,
		one,
		six,
		two,
		five,
		four,
		four,
		two,
		five,
		one,
		six,
		two,
		five,
	];
}

function aabaBars(tonic: number): ChordSymbol[] {
	const sectionA = eightA(tonic);
	const bridge = [
		{ quality: "dom7", root: (tonic + 4) % 12 },
		{ quality: "dom7", root: (tonic + 4) % 12 },
		{ quality: "dom7", root: (tonic + 9) % 12 },
		{ quality: "dom7", root: (tonic + 9) % 12 },
		{ quality: "dom7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
	] as ChordSymbol[];
	return [...sectionA, ...sectionA, ...bridge, ...sectionA];
}

function eightA(tonic: number): ChordSymbol[] {
	const one: ChordSymbol = { quality: "maj7", root: tonic };
	const six: ChordSymbol = {
		quality: "min7",
		root: (tonic + 9) % 12,
	};
	const two: ChordSymbol = {
		quality: "min7",
		root: (tonic + 2) % 12,
	};
	const five: ChordSymbol = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	};
	return [one, six, two, five, one, six, two, five];
}
