// Harmonic and melodic building blocks for the nocturne composer: flat
// keys, functional phrase harmony with half/authentic cadences, and the
// diatonic helpers that keep both hands on chord tones and scale steps.
export interface NocturneKey {
	mode: "major" | "minor";
	name: string;
	tonicPc: number;
}

type NocturneDegree =
	| "I"
	| "vi"
	| "ii"
	| "IV"
	| "V"
	| "V/V"
	| "V/vi"
	| "cad64"
	| "i"
	| "VI"
	| "iv"
	| "III"
	| "V/III"
	| "iio";

export interface NocturneChord {
	bassMidi: number;
	bassPc: number;
	degree: NocturneDegree;
	triadPcs: readonly number[];
}

// Form bounds in bars: A and its ornamented reprise match, B contrasts,
// and the tag re-establishes tonic for the loop seam.
export const NOCTURNE_A_BARS_MIN = 8;
export const NOCTURNE_A_BARS_MAX = 12;
export const NOCTURNE_B_BARS = 8;
export const NOCTURNE_TAG_BARS_MIN = 2;
export const NOCTURNE_TAG_BARS_MAX = 4;

export const NOCTURNE_TEMPO_MIN = 50;
export const NOCTURNE_TEMPO_MAX = 64;

export const KEYS: readonly NocturneKey[] = [
	{ mode: "major", name: "Eb major", tonicPc: 3 },
	{ mode: "major", name: "Db major", tonicPc: 1 },
	{ mode: "major", name: "Bb major", tonicPc: 10 },
	{ mode: "minor", name: "C minor", tonicPc: 0 },
	{ mode: "minor", name: "F minor", tonicPc: 5 },
];

export const MELODY_LOW = 65;
export const MELODY_HIGH = 84;
const MELODY_OCTAVE_LOW = 72;
const MELODY_OCTAVE_HIGH = 83;
const BASS_LOW = 29;
const BASS_HIGH = 39;
const UPPER_LOW = 48;
const UPPER_HIGH = 64;

export function nocturneBeatsRange(): { max: number; min: number } {
	const minBars =
		NOCTURNE_A_BARS_MIN * 2 + NOCTURNE_B_BARS + NOCTURNE_TAG_BARS_MIN;
	const maxBars =
		NOCTURNE_A_BARS_MAX * 2 + NOCTURNE_B_BARS + NOCTURNE_TAG_BARS_MAX;
	return { max: maxBars * 4, min: minBars * 4 };
}

export function buildAProgression(
	key: NocturneKey,
	bars: number,
): NocturneChord[] {
	const antecedentLength = Math.ceil(bars / 2);
	const consequentLength = bars - antecedentLength;
	const antecedent = buildAntecedent(key, antecedentLength);
	const consequent = buildConsequent(key, consequentLength);
	return [...antecedent, ...consequent];
}

function buildAntecedent(key: NocturneKey, length: number): NocturneChord[] {
	const degrees =
		key.mode === "major" ? antecedentMajor(length) : antecedentMinor(length);
	return degrees.map((degree) => chordFor(key, degree));
}

function buildConsequent(key: NocturneKey, length: number): NocturneChord[] {
	const degrees =
		key.mode === "major" ? consequentMajor(length) : consequentMinor(length);
	return degrees.map((degree) => chordFor(key, degree));
}

function antecedentMajor(length: number): NocturneDegree[] {
	switch (length) {
		case 4:
			return ["I", "vi", "ii", "V"];
		case 5:
			return ["I", "vi", "IV", "ii", "V"];
		default:
			return ["I", "vi", "I", "IV", "ii", "V"];
	}
}

function antecedentMinor(length: number): NocturneDegree[] {
	switch (length) {
		case 4:
			return ["i", "VI", "iio", "V"];
		case 5:
			return ["i", "VI", "iv", "iio", "V"];
		default:
			return ["i", "VI", "i", "iv", "iio", "V"];
	}
}

function consequentMajor(length: number): NocturneDegree[] {
	switch (length) {
		case 4:
			return ["I", "IV", "V", "I"];
		case 5:
			return ["I", "vi", "cad64", "V", "I"];
		default:
			return ["I", "vi", "IV", "cad64", "V", "I"];
	}
}

function consequentMinor(length: number): NocturneDegree[] {
	switch (length) {
		case 4:
			return ["i", "iv", "V", "i"];
		case 5:
			return ["i", "VI", "cad64", "V", "i"];
		default:
			return ["i", "VI", "iv", "cad64", "V", "i"];
	}
}

export function buildBProgression(key: NocturneKey): NocturneChord[] {
	const degrees: NocturneDegree[] =
		key.mode === "major"
			? ["vi", "V/vi", "vi", "IV", "V/V", "cad64", "V", "V"]
			: ["III", "V/III", "III", "iv", "V", "cad64", "V", "V"];
	return degrees.map((degree) => chordFor(key, degree));
}

export function buildTagProgression(
	key: NocturneKey,
	bars: number,
): NocturneChord[] {
	const tonic: NocturneDegree = key.mode === "major" ? "I" : "i";
	const subdominant: NocturneDegree = key.mode === "major" ? "IV" : "iv";
	let degrees: NocturneDegree[];
	if (bars === 2) {
		degrees = ["V", tonic];
	} else if (bars === 3) {
		degrees = ["cad64", "V", tonic];
	} else {
		degrees = [tonic, subdominant, "V", tonic];
	}
	return degrees.map((degree) => chordFor(key, degree));
}

function chordFor(key: NocturneKey, degree: NocturneDegree): NocturneChord {
	const { bassRel, triadRel } = degreeIntervals(key.mode, degree);
	const bassPc = (key.tonicPc + bassRel) % 12;
	const triadPcs = triadRel.map((rel) => (key.tonicPc + rel) % 12);
	return {
		bassMidi: bassMidiForPc(bassPc),
		bassPc,
		degree,
		triadPcs,
	};
}

function degreeIntervals(
	mode: "major" | "minor",
	degree: NocturneDegree,
): { bassRel: number; triadRel: readonly number[] } {
	switch (degree) {
		case "I":
			return { bassRel: 0, triadRel: [0, 4, 7] };
		case "vi":
			return { bassRel: 9, triadRel: [9, 12, 16] };
		case "ii":
			return { bassRel: 2, triadRel: [2, 5, 9] };
		case "IV":
			return { bassRel: 5, triadRel: [5, 9, 12] };
		case "V":
			return { bassRel: 7, triadRel: [7, 11, 14] };
		case "V/V":
			return { bassRel: 2, triadRel: [2, 6, 9] };
		case "V/vi":
			return { bassRel: 4, triadRel: [4, 8, 11] };
		case "cad64":
			return mode === "major"
				? { bassRel: 7, triadRel: [0, 4, 7] }
				: { bassRel: 7, triadRel: [0, 3, 7] };
		case "i":
			return { bassRel: 0, triadRel: [0, 3, 7] };
		case "VI":
			return { bassRel: 8, triadRel: [8, 12, 15] };
		case "iv":
			return { bassRel: 5, triadRel: [5, 8, 12] };
		case "III":
			return { bassRel: 3, triadRel: [3, 7, 10] };
		case "V/III":
			return { bassRel: 10, triadRel: [10, 14, 17] };
		case "iio":
			return { bassRel: 2, triadRel: [2, 5, 8] };
	}
}

function bassMidiForPc(targetPc: number): number {
	for (let midi = BASS_LOW; midi <= BASS_HIGH; midi += 1) {
		if (midiPc(midi) === targetPc) {
			return midi;
		}
	}
	throw new Error(`No bass MIDI for pc ${String(targetPc)} in range`);
}

export function passingTone(
	key: NocturneKey,
	from: number,
	to: number,
): number {
	if (from === to) {
		return diatonicNeighbor(key, from, 1);
	}
	const midpoint = (from + to) / 2;
	let best: number | null = null;
	for (let midi = MELODY_LOW; midi <= MELODY_HIGH; midi += 1) {
		if (!isDiatonic(key, midi)) {
			continue;
		}
		if (
			best === null ||
			Math.abs(midi - midpoint) < Math.abs(best - midpoint)
		) {
			best = midi;
		}
	}
	if (best === null) {
		throw new Error("No diatonic passing tone");
	}
	return best;
}

export function diatonicNeighbor(
	key: NocturneKey,
	pitch: number,
	direction: 1 | -1,
): number {
	if (direction === 1) {
		for (let midi = pitch + 1; midi <= MELODY_HIGH; midi += 1) {
			if (isDiatonic(key, midi)) {
				return midi;
			}
		}
		for (let midi = pitch - 1; midi >= MELODY_LOW; midi -= 1) {
			if (isDiatonic(key, midi)) {
				return midi;
			}
		}
	} else {
		for (let midi = pitch - 1; midi >= MELODY_LOW; midi -= 1) {
			if (isDiatonic(key, midi)) {
				return midi;
			}
		}
		for (let midi = pitch + 1; midi <= MELODY_HIGH; midi += 1) {
			if (isDiatonic(key, midi)) {
				return midi;
			}
		}
	}
	throw new Error("No diatonic neighbor");
}

export function isDiatonic(key: NocturneKey, midi: number): boolean {
	const steps =
		key.mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
	return steps.includes((midiPc(midi) - key.tonicPc + 12) % 12);
}

export function tonicMelody(key: NocturneKey): number {
	return melodyMidiForPc(key.tonicPc);
}

export function leadingMelody(key: NocturneKey): number {
	// One semitone below the tonic so the authentic resolution steps
	// up instead of leaping a seventh down to a low tonic octave.
	return tonicMelody(key) - 1;
}

export function scaleMelody(key: NocturneKey, steps: number): number {
	return tonicMelody(key) + steps;
}

function melodyMidiForPc(targetPc: number): number {
	for (let midi = MELODY_OCTAVE_LOW; midi <= MELODY_OCTAVE_HIGH; midi += 1) {
		if (midiPc(midi) === targetPc) {
			return midi;
		}
	}
	throw new Error(`No melody MIDI for pc ${String(targetPc)}`);
}

export function nearestChordTone(
	triadPcs: readonly number[],
	previous: number,
): number {
	let best: number | null = null;
	for (let midi = MELODY_LOW; midi <= MELODY_HIGH; midi += 1) {
		if (!triadPcs.includes(midiPc(midi))) {
			continue;
		}
		if (
			best === null ||
			Math.abs(midi - previous) < Math.abs(best - previous)
		) {
			best = midi;
		}
	}
	if (best === null) {
		throw new Error("No chord tone in melody range");
	}
	return best;
}

export function upperTones(
	triadPcs: readonly number[],
): [number, number, number] {
	const tones: number[] = [];
	for (let midi = UPPER_LOW; midi <= UPPER_HIGH; midi += 1) {
		if (triadPcs.includes(midiPc(midi))) {
			tones.push(midi);
			if (tones.length === 3) {
				break;
			}
		}
	}
	if (tones.length !== 3) {
		throw new Error("Triad does not span the upper range");
	}
	return [tones[0] as number, tones[1] as number, tones[2] as number];
}

function midiPc(midi: number): number {
	return ((midi % 12) + 12) % 12;
}
