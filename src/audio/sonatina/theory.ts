import { SAMPLE_RANGES } from "../samples";

// Theory building blocks for the sonatina composer: the allowed major
// keys, scale degrees, diatonic triads with inversions, transposition,
// and octave-preserving clamps into the sampled violin/piano ranges.
export const SONATINA_KEYS = ["C", "G", "F", "D"] as const;

export type SonatinaKey = (typeof SONATINA_KEYS)[number];

export type TriadQuality = "major" | "minor" | "diminished";

export interface Triad {
	fifthPc: number;
	quality: TriadQuality;
	rootPc: number;
	thirdPc: number;
}

const TONIC_PITCH_CLASS: Record<SonatinaKey, number> = {
	C: 0,
	D: 2,
	F: 5,
	G: 7,
};

// Semitone offsets of the major scale from its tonic.
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11] as const;

export function tonicPitchClass(key: SonatinaKey): number {
	const pc = TONIC_PITCH_CLASS[key];
	if (pc === undefined) {
		throw new Error(`Unknown sonatina key: ${String(key)}`);
	}
	return pc;
}

export function majorScalePitchClasses(key: SonatinaKey): readonly number[] {
	return majorScaleForTonic(tonicPitchClass(key));
}

// Generic major scale from any tonic pitch class (0–11): the dominant-key
// areas of the development need keys outside the four tonic choices
// (e.g. A major as V of D), and the math is identical.
export function majorScaleForTonic(tonicPc: number): readonly number[] {
	assertPitchClass(tonicPc);
	return MAJOR_STEPS.map((step) => (tonicPc + step) % 12);
}

export function scaleDegreePitchClass(
	key: SonatinaKey,
	degree: number,
): number {
	assertDegree(degree);
	const scale = majorScalePitchClasses(key);
	return scale[degree - 1] as number;
}

export function isScaleTone(key: SonatinaKey, midi: number): boolean {
	assertMidi(midi);
	const scale = majorScalePitchClasses(key);
	return scale.includes(pitchClass(midi));
}

export function diatonicTriad(key: SonatinaKey, degree: number): Triad {
	return diatonicTriadForTonic(tonicPitchClass(key), degree);
}

// Same diatonic stack as diatonicTriad, but from an explicit tonic pitch
// class so secondary/dominant areas can use any key.
export function diatonicTriadForTonic(tonicPc: number, degree: number): Triad {
	assertPitchClass(tonicPc);
	assertDegree(degree);
	const scale = majorScaleForTonic(tonicPc);
	const rootPc = scale[degree - 1] as number;
	const thirdPc = scale[(degree + 1) % 7] as number;
	const fifthPc = scale[(degree + 3) % 7] as number;
	const thirdInterval = (thirdPc - rootPc + 12) % 12;
	const fifthInterval = (fifthPc - rootPc + 12) % 12;
	let quality: TriadQuality;
	if (thirdInterval === 4 && fifthInterval === 7) {
		quality = "major";
	} else if (thirdInterval === 3 && fifthInterval === 7) {
		quality = "minor";
	} else if (thirdInterval === 3 && fifthInterval === 6) {
		quality = "diminished";
	} else {
		throw new Error(
			`Non-diatonic triad on degree ${degree} of tonic ${tonicPc}: ${rootPc},${thirdPc},${fifthPc}`,
		);
	}
	return { fifthPc, quality, rootPc, thirdPc };
}

export function transpose(midi: number, semitones: number): number {
	assertMidi(midi);
	if (!Number.isInteger(semitones)) {
		throw new Error(`Transposition must be whole semitones: ${semitones}`);
	}
	const result = midi + semitones;
	assertMidi(result);
	return result;
}

// Close-position voicing, ascending: root position and its two inversions.
// Pitch classes are preserved; only the octave placement changes.
export function triadVoicing(
	rootMidi: number,
	quality: TriadQuality,
	inversion: 0 | 1 | 2,
): readonly [number, number, number] {
	assertMidi(rootMidi);
	if (inversion !== 0 && inversion !== 1 && inversion !== 2) {
		throw new Error(`Inversion must be 0, 1, or 2: ${inversion}`);
	}
	const thirdInterval = quality === "major" ? 4 : 3;
	const fifthInterval = quality === "diminished" ? 6 : 7;
	const tones = [rootMidi, rootMidi + thirdInterval, rootMidi + fifthInterval];
	for (const tone of tones) {
		assertMidi(tone);
	}
	if (inversion === 0) {
		return [tones[0] as number, tones[1] as number, tones[2] as number];
	}
	if (inversion === 1) {
		return [tones[1] as number, tones[2] as number, tones[0] as number] //
			.map((tone, index) => (index === 2 ? tone + 12 : tone))
			.sort((a, b) => a - b) as [number, number, number];
	}
	return [tones[2] as number, tones[0] as number, tones[1] as number] //
		.map((tone, index) => (index === 0 ? tone : tone + 12))
		.sort((a, b) => a - b) as [number, number, number];
}

// Fold by octaves into [low, high], preserving pitch class. Both sonatina
// ranges span at least an octave, so every pitch class fits.
export function fitRange(midi: number, low: number, high: number): number {
	if (
		!Number.isInteger(midi) ||
		!Number.isInteger(low) ||
		!Number.isInteger(high)
	) {
		throw new Error(`Range bounds must be integers: ${midi} in ${low}–${high}`);
	}
	if (high < low) {
		throw new Error(`Invalid range: ${low}–${high}`);
	}
	if (high - low < 11) {
		throw new Error(`Range ${low}–${high} cannot hold every pitch class`);
	}
	let fitted = midi;
	while (fitted < low) {
		fitted += 12;
	}
	while (fitted > high) {
		fitted -= 12;
	}
	return fitted;
}

export function clampViolin(midi: number): number {
	return fitRange(midi, SAMPLE_RANGES.violin.low, SAMPLE_RANGES.violin.high);
}

export function clampPiano(midi: number): number {
	return fitRange(midi, SAMPLE_RANGES.piano.low, SAMPLE_RANGES.piano.high);
}

function pitchClass(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function assertDegree(degree: number): void {
	if (!Number.isInteger(degree) || degree < 1 || degree > 7) {
		throw new Error(`Scale degree must be 1–7: ${degree}`);
	}
}

function assertPitchClass(pc: number): void {
	if (!Number.isInteger(pc) || pc < 0 || pc > 11) {
		throw new Error(`Pitch class must be 0–11: ${pc}`);
	}
}

function assertMidi(midi: number): void {
	if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
		throw new Error(`MIDI note must be 0–127: ${midi}`);
	}
}
