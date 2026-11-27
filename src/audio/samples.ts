export type SampleInstrument =
	| "bass"
	| "cello"
	| "piano"
	| "trumpet"
	| "violin";

export type SampleMap = Record<string, string>;

// Map keys keep musical "#" while files use "s" because "#" is unsafe in filenames and URLs.
const PIANO_MAP: SampleMap = {
	C3: "C3.mp3",
	"D#3": "Ds3.mp3",
	"F#3": "Fs3.mp3",
	A3: "A3.mp3",
	C4: "C4.mp3",
	"D#4": "Ds4.mp3",
	"F#4": "Fs4.mp3",
	A4: "A4.mp3",
	C5: "C5.mp3",
	"D#5": "Ds5.mp3",
	"F#5": "Fs5.mp3",
	A5: "A5.mp3",
	C6: "C6.mp3",
	"D#6": "Ds6.mp3",
	"F#6": "Fs6.mp3",
	A6: "A6.mp3",
	C7: "C7.mp3",
};

const BASS_MAP: SampleMap = {
	E1: "E1.mp3",
	"F#1": "Fs1.mp3",
	G1: "G1.mp3",
	"A#1": "As1.mp3",
	C2: "C2.mp3",
	D2: "D2.mp3",
	E2: "E2.mp3",
	"F#2": "Fs2.mp3",
	"G#2": "Gs2.mp3",
	A2: "A2.mp3",
	"C#3": "Cs3.mp3",
};

const CELLO_MAP: SampleMap = {
	C2: "C2.mp3",
	E2: "E2.mp3",
	G2: "G2.mp3",
	B2: "B2.mp3",
	D3: "D3.mp3",
	F3: "F3.mp3",
	A3: "A3.mp3",
	C4: "C4.mp3",
};

const TRUMPET_MAP: SampleMap = {
	G4: "G4.mp3",
	"A#4": "As4.mp3",
	D5: "D5.mp3",
	F5: "F5.mp3",
	A5: "A5.mp3",
};

const VIOLIN_MAP: SampleMap = {
	C5: "C5.mp3",
	E5: "E5.mp3",
	G5: "G5.mp3",
	A5: "A5.mp3",
	C6: "C6.mp3",
};

export const SAMPLE_MAPS: Record<SampleInstrument, SampleMap> = {
	bass: BASS_MAP,
	cello: CELLO_MAP,
	piano: PIANO_MAP,
	trumpet: TRUMPET_MAP,
	violin: VIOLIN_MAP,
};

export const INSTRUMENTS = Object.keys(SAMPLE_MAPS) as SampleInstrument[];

export const SAMPLER_CONFIGS: Record<
	SampleInstrument,
	{ attack: number; release: number; volume: number }
> = {
	bass: { attack: 0, release: 0.5, volume: -6 },
	cello: { attack: 0, release: 0.5, volume: -8 },
	piano: { attack: 0, release: 1, volume: -10 },
	trumpet: { attack: 0, release: 1, volume: -5 },
	violin: { attack: 0, release: 1, volume: -6 },
};

// Lowest and highest MIDI each instrument must render. Piano covers the
// keyboard parts (lines, Alberti bass, comp stabs); bass covers the jazz
// walk; cello covers the pop ostinato (C2–C4); trumpet covers the jazz lead;
// violin covers the classical leads (degrees 7–14 over base 60).
export const SAMPLE_RANGES: Record<
	SampleInstrument,
	{ low: number; high: number }
> = {
	bass: { low: 29, high: 48 },
	cello: { low: 36, high: 60 },
	piano: { low: 60, high: 91 },
	trumpet: { low: 69, high: 84 },
	violin: { low: 72, high: 84 },
};

export const SAMPLE_BUDGET_BYTES = 20 * 1024 * 1024;

export function basePath(instrument: SampleInstrument): string {
	return `${import.meta.env.BASE_URL}samples/${instrument}/`;
}

export function nearestSampleMidi(map: SampleMap, midi: number): number {
	const midis = sampleMidis(map);
	if (midis.length === 0) {
		throw new Error("Empty sample map");
	}
	return nearestMidi(midis, midi);
}

export function coverageGaps(
	map: SampleMap,
	low: number,
	high: number,
): number[] {
	if (!Number.isInteger(low) || !Number.isInteger(high)) {
		throw new Error(`Range bounds must be integers: ${low}–${high}`);
	}
	if (high < low) {
		throw new Error(`Invalid range: ${low}–${high}`);
	}
	const midis = sampleMidis(map);
	if (midis.length === 0) {
		throw new Error("Empty sample map");
	}
	const gaps: number[] = [];
	for (let midi = low; midi <= high; midi += 1) {
		if (Math.abs(nearestMidi(midis, midi) - midi) > 3) {
			gaps.push(midi);
		}
	}
	return gaps;
}

function nearestMidi(midis: number[], midi: number): number {
	let best = midis[0] as number;
	for (const candidate of midis) {
		if (Math.abs(candidate - midi) < Math.abs(best - midi)) {
			best = candidate;
		}
	}
	return best;
}

function sampleMidis(map: SampleMap): number[] {
	return Object.keys(map)
		.map(noteNameToMidi)
		.sort((a, b) => a - b);
}

const SEMITONE_OFFSETS = {
	A: 9,
	B: 11,
	C: 0,
	D: 2,
	E: 4,
	F: 5,
	G: 7,
} as const;

type NoteLetter = keyof typeof SEMITONE_OFFSETS;

function noteNameToMidi(note: string): number {
	const match = /^([A-G])([#b]?)(-?\d+)$/.exec(note);
	if (match === null) {
		throw new Error(`Invalid note name: ${note}`);
	}
	const letter = match[1] as NoteLetter;
	const accidental = match[2] as string;
	const octave = Number(match[3]);
	const base = SEMITONE_OFFSETS[letter];
	const shift = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
	return (octave + 1) * 12 + base + shift;
}
