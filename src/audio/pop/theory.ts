import { intBetween, pickFrom, type RandomSource } from "../rng";

// Short intro into a literary stanza, lifted pre-chorus, singable refrain,
// stripped bridge, lifted final refrain, stinger outro. Single BPM per piece;
// the faster refrain feel comes from double-time subdivision, not meter change.
export const POP_TEMPO_MIN = 100;
export const POP_TEMPO_MAX = 120;

const POP_BEATS_MIN = 128;
const POP_BEATS_MAX = 140;

export function popBeatsRange(): { max: number; min: number } {
	return { max: POP_BEATS_MAX, min: POP_BEATS_MIN };
}

export type PopMode = "major" | "minor";

export interface PopKey {
	mode: PopMode;
	name: string;
	tonicPc: number;
}

// Piano- and string-friendly centers: C G D F Bb plus relative minors.
export const POP_KEYS: readonly PopKey[] = [
	{ mode: "major", name: "C", tonicPc: 0 },
	{ mode: "major", name: "G", tonicPc: 7 },
	{ mode: "major", name: "D", tonicPc: 2 },
	{ mode: "major", name: "F", tonicPc: 5 },
	{ mode: "major", name: "Bb", tonicPc: 10 },
	{ mode: "minor", name: "Am", tonicPc: 9 },
	{ mode: "minor", name: "Em", tonicPc: 4 },
	{ mode: "minor", name: "Bm", tonicPc: 11 },
	{ mode: "minor", name: "Dm", tonicPc: 2 },
	{ mode: "minor", name: "Gm", tonicPc: 7 },
];

export function pickKey(rng: RandomSource): PopKey {
	return pickFrom(rng, POP_KEYS);
}

export function pickTempo(rng: RandomSource): number {
	return intBetween(rng, POP_TEMPO_MIN, POP_TEMPO_MAX);
}

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10] as const;

export function scaleSteps(mode: PopMode): readonly number[] {
	return mode === "major" ? MAJOR_STEPS : MINOR_STEPS;
}

export function degreeOffset(mode: PopMode, degree: number): number {
	assertDegree(degree);
	return scaleSteps(mode)[degree - 1] as number;
}

// Harmony root: minor vii° is built on the raised leading tone (so it
// resolves as a true leading-tone chord), while the scale itself keeps the
// natural flat seventh for melody and passing tones.
export function degreeRootOffset(mode: PopMode, degree: number): number {
	assertDegree(degree);
	if (mode === "minor" && degree === 7) {
		return 11;
	}
	return degreeOffset(mode, degree);
}

// Triad quality per degree: major uses I ii iii IV V vi vii°; minor uses
// natural-minor i ii° III iv v VI VII with a raised leading tone for V/VII
// when they carry dominant function (handled in chordIntervals).
function triadThird(mode: PopMode, degree: number): number {
	if (mode === "major") {
		return degree === 1 || degree === 4 || degree === 5 ? 4 : 3;
	}
	return degree === 3 || degree === 6 || degree === 7 ? 4 : 3;
}

function triadFifth(mode: PopMode, degree: number): number {
	if (mode === "major") {
		return degree === 7 ? 6 : 7;
	}
	return degree === 2 ? 6 : 7;
}

export function chordIntervals(mode: PopMode, degree: number): number[] {
	assertDegree(degree);
	// Dominant function in minor borrows the harmonic leading tone so V is
	// major and VII is diminished; otherwise degrees follow natural minor.
	if (mode === "minor" && (degree === 5 || degree === 7)) {
		return degree === 5 ? [0, 4, 7] : [0, 3, 6];
	}
	return [0, triadThird(mode, degree), triadFifth(mode, degree)];
}

export type HarmonicFunction = "dominant" | "subdominant" | "tonic";

export function degreeFunction(
	mode: PopMode,
	degree: number,
): HarmonicFunction {
	assertDegree(degree);
	if (mode === "major") {
		if (degree === 1 || degree === 6 || degree === 3) {
			return "tonic";
		}
		if (degree === 5 || degree === 7) {
			return "dominant";
		}
		return "subdominant";
	}
	if (degree === 1 || degree === 3 || degree === 6) {
		return "tonic";
	}
	if (degree === 5 || degree === 7) {
		return "dominant";
	}
	return "subdominant";
}

const TONIC_DEGREES: Record<PopMode, readonly number[]> = {
	major: [1, 6, 3],
	minor: [1, 3, 6],
};
const SUBDOMINANT_DEGREES: Record<PopMode, readonly number[]> = {
	major: [4, 2],
	minor: [4, 6, 2],
};
const DOMINANT_DEGREES: Record<PopMode, readonly number[]> = {
	major: [5, 7],
	minor: [5, 7],
};

export interface ProgressionOptions {
	endWithCadence?: boolean;
}

// Mid-century song turns kept diatonic to the key: major leans on
// I–vi–IV–V, natural minor on i–VI–III–VII (natural flat seventh).
export const VINTAGE_MAJOR_FAMILY: readonly number[] = [1, 6, 4, 5];
export const VINTAGE_MINOR_FAMILY: readonly number[] = [1, 6, 3, 7];

export type ModalAche = "dorianFour" | "flatSeven";

export function acheForMode(mode: PopMode): ModalAche {
	return mode === "major" ? "flatSeven" : "dorianFour";
}

export interface VintageLoop {
	acheIndex: number;
	degrees: number[];
}

// One 8-bar refrain loop from the vintage families: starts on tonic, ends on
// dominant so the next tonic arrives as an authentic cadence, and carries a
// single modal ache (flat VII major in major, Dorian IV major in minor) at a
// varying middle position. Varies per seed via the middle-turn order.
export function composeVintageLoop(
	rng: RandomSource,
	mode: PopMode,
	length: number,
): VintageLoop {
	if (!Number.isInteger(length) || length < 4) {
		throw new Error(`Vintage loop length must be an integer >= 4: ${length}`);
	}
	const family = mode === "major" ? VINTAGE_MAJOR_FAMILY : VINTAGE_MINOR_FAMILY;
	const degrees: number[] = [1];
	while (degrees.length < length - 1) {
		const candidates = family.filter(
			(degree) => degree !== degrees[degrees.length - 1],
		);
		degrees.push(pickFrom(rng, candidates.length > 0 ? candidates : family));
	}
	degrees.push(5);
	const acheIndex = intBetween(rng, 2, length - 3);
	const acheDegree = mode === "major" ? 7 : 4;
	degrees[acheIndex] = acheDegree;
	return { acheIndex, degrees };
}

// Spells a vintage slot: natural VII (flat-seventh major) in minor stays
// diatonic, while the ache borrows one color — flat VII major in major,
// Dorian IV major in minor — plus an optional seventh for dominant tension.
export function spellVintageChord(
	tonicMidi: number,
	mode: PopMode,
	degree: number,
	options: { ache?: boolean; seventh?: boolean } = {},
): number[] {
	if (options.ache === true) {
		if (mode === "major") {
			const root = tonicMidi + 10;
			const tones = [root, root + 4, root + 7];
			if (options.seventh === true) {
				tones.push(root + 10);
			}
			return tones;
		}
		const root = tonicMidi + degreeRootOffset(mode, 4);
		const tones = [root, root + 4, root + 7];
		if (options.seventh === true) {
			tones.push(root + 10);
		}
		return tones;
	}
	if (mode === "minor" && degree === 7) {
		const root = tonicMidi + 10;
		const tones = [root, root + 4, root + 7];
		if (options.seventh === true) {
			tones.push(root + 10);
		}
		return tones;
	}
	return spellChord(
		tonicMidi,
		mode,
		degree,
		options.seventh === true ? { seventh: true } : {},
	);
}

// Whole-step lift for the final refrain: chromatic +2 (major stays major,
// natural minor stays natural minor) so bass, piano, and violin shift together.
export function liftWholeStep(midi: number): number {
	return midi + 2;
}

export function liftedTonicPc(tonicPc: number): number {
	return (((tonicPc + 2) % 12) + 12) % 12;
}

// One original progression per section from generic function rules: start on
// tonic, wander tonic <-> subdominant, visit dominant, resolve. The final two
// slots form an authentic cadence (V–I or VII–i) when endWithCadence is set.
export function composeProgression(
	rng: RandomSource,
	mode: PopMode,
	length: number,
	options: ProgressionOptions = {},
): number[] {
	if (!Number.isInteger(length) || length <= 0) {
		throw new Error(`Progression length must be a positive integer: ${length}`);
	}
	const endWithCadence = options.endWithCadence ?? false;
	if (endWithCadence && length === 1) {
		return [1];
	}
	const degrees: number[] = [1];
	while (degrees.length < length) {
		const remaining = length - degrees.length;
		if (endWithCadence && remaining === 2) {
			degrees.push(pickFrom(rng, DOMINANT_DEGREES[mode]));
			continue;
		}
		if (endWithCadence && remaining === 1) {
			degrees.push(1);
			continue;
		}
		const previous = degrees[degrees.length - 1] as number;
		degrees.push(pickNextDegree(rng, mode, previous));
	}
	return degrees;
}

function pickNextDegree(
	rng: RandomSource,
	mode: PopMode,
	previous: number,
): number {
	const roll = rng();
	const fn = degreeFunction(mode, previous);
	if (fn === "tonic") {
		if (roll < 0.4) {
			return pickFrom(rng, SUBDOMINANT_DEGREES[mode]);
		}
		if (roll < 0.6) {
			return pickFrom(rng, DOMINANT_DEGREES[mode]);
		}
		return pickFrom(rng, TONIC_DEGREES[mode]);
	}
	if (fn === "subdominant") {
		if (roll < 0.5) {
			return pickFrom(rng, DOMINANT_DEGREES[mode]);
		}
		if (roll < 0.8) {
			return pickFrom(rng, TONIC_DEGREES[mode]);
		}
		return pickFrom(rng, SUBDOMINANT_DEGREES[mode]);
	}
	if (roll < 0.65) {
		return 1;
	}
	if (roll < 0.85) {
		return pickFrom(rng, TONIC_DEGREES[mode]);
	}
	return pickFrom(rng, SUBDOMINANT_DEGREES[mode]);
}

// Absolute MIDI of a scale degree above a tonic MIDI (degree may exceed the
// octave; every 7 degrees adds 12 semitones before the interval lookup).
export function degreeMidi(
	tonicMidi: number,
	mode: PopMode,
	degree: number,
): number {
	if (!Number.isInteger(degree)) {
		throw new Error(`Degree must be an integer: ${degree}`);
	}
	const steps = scaleSteps(mode);
	const normalized = (((degree - 1) % 7) + 7) % 7;
	const octaves = Math.floor((degree - 1) / 7);
	return tonicMidi + octaves * 12 + (steps[normalized] as number);
}

// Diatonic steps from one MIDI to another along the key (both snap to the
// nearest scale tone first, so motif contours survive transposition).
export function diatonicStepsBetween(
	tonicMidi: number,
	mode: PopMode,
	from: number,
	to: number,
): number {
	return (
		Math.round(midiToDegreeFloat(tonicMidi, mode, to)) -
		Math.round(midiToDegreeFloat(tonicMidi, mode, from))
	);
}

// Nearest scale tone to a MIDI inside a range (chromatic clamps to the range
// edge can land off-key, so search scale tones instead).
export function nearestScaleTone(
	tonicMidi: number,
	mode: PopMode,
	midi: number,
	low: number,
	high: number,
): number {
	if (high < low) {
		throw new Error(`Invalid range: ${low}–${high}`);
	}
	const bottom = Math.floor(midiToDegreeFloat(tonicMidi, mode, low)) - 1;
	const top = Math.ceil(midiToDegreeFloat(tonicMidi, mode, high)) + 1;
	let best = low;
	let bestDistance = Infinity;
	for (let degree = bottom; degree <= top; degree += 1) {
		const candidate = degreeMidi(tonicMidi, mode, degree);
		if (candidate < low || candidate > high) {
			continue;
		}
		const distance = Math.abs(candidate - midi);
		if (distance < bestDistance) {
			bestDistance = distance;
			best = candidate;
		}
	}
	return best;
}

// Root/third/fifth (+ optional seventh) spelled above a tonic MIDI.
export function spellChord(
	tonicMidi: number,
	mode: PopMode,
	degree: number,
	options: { seventh?: boolean } = {},
): number[] {
	assertDegree(degree);
	const root = tonicMidi + degreeRootOffset(mode, degree);
	const tones = chordIntervals(mode, degree).map((interval) => root + interval);
	if (options.seventh === true) {
		tones.push(root + seventhInterval(mode, degree));
	}
	return tones;
}

// Diatonic seventh per degree: major has maj7 on I/IV; minor (with the
// harmonic raised leading tone on V/vii°) has maj7 on III/VI and a diminished
// seventh (9 semitones) on vii°.
function seventhInterval(mode: PopMode, degree: number): number {
	if (mode === "major") {
		return degree === 1 || degree === 4 ? 11 : 10;
	}
	if (degree === 7) {
		return 9;
	}
	return degree === 3 || degree === 6 ? 11 : 10;
}

// Shift a chord voicing by octaves until its lowest note sits at or above
// `low` while the highest note stays at or below `high`.
export function fitVoicingInRange(
	tones: readonly number[],
	low: number,
	high: number,
): number[] {
	if (tones.length === 0) {
		throw new Error("Cannot voice an empty chord");
	}
	if (high < low) {
		throw new Error(`Invalid range: ${low}–${high}`);
	}
	let voiced = [...tones].sort((a, b) => a - b);
	while (voiced[0] !== undefined && (voiced[0] as number) < low) {
		voiced = voiced.map((midi) => midi + 12);
	}
	while (
		voiced[voiced.length - 1] !== undefined &&
		(voiced[voiced.length - 1] as number) > high
	) {
		const shifted = voiced.map((midi) => midi - 12);
		if ((shifted[0] as number) < low) {
			break;
		}
		voiced = shifted;
	}
	return voiced;
}

export function voicePianoChord(
	tones: readonly number[],
	low = 60,
	high = 91,
): number[] {
	return fitVoicingInRange(tones, low, high);
}

// Move a MIDI note by scale steps within the key (positive = up). Chromatic
// neighbors snap to the nearest scale tone first so the result stays diatonic.
export function transposeDiatonic(
	tonicMidi: number,
	mode: PopMode,
	midi: number,
	steps: number,
): number {
	if (!Number.isInteger(steps)) {
		throw new Error(`Steps must be an integer: ${steps}`);
	}
	if (!Number.isInteger(midi)) {
		throw new Error(`MIDI must be an integer: ${midi}`);
	}
	const snapped = snapToScale(tonicMidi, mode, midi);
	const currentDegree = midiToDegree(tonicMidi, mode, snapped);
	return degreeMidi(tonicMidi, mode, currentDegree + steps);
}

function snapToScale(tonicMidi: number, mode: PopMode, midi: number): number {
	const degree = midiToDegreeFloat(tonicMidi, mode, midi);
	return degreeMidi(tonicMidi, mode, Math.round(degree));
}

function midiToDegreeFloat(
	tonicMidi: number,
	mode: PopMode,
	midi: number,
): number {
	const steps = scaleSteps(mode);
	const relative = midi - tonicMidi;
	const octave = Math.floor(relative / 12);
	const pc = ((relative % 12) + 12) % 12;
	let best = 1;
	let bestDistance = Infinity;
	for (const [index, interval] of steps.entries()) {
		const distance = Math.abs(interval - pc);
		if (distance < bestDistance) {
			bestDistance = distance;
			best = index + 1;
		}
	}
	return best + octave * 7;
}

function midiToDegree(tonicMidi: number, mode: PopMode, midi: number): number {
	return Math.round(midiToDegreeFloat(tonicMidi, mode, midi));
}

function assertDegree(degree: number): void {
	if (!Number.isInteger(degree) || degree < 1 || degree > 7) {
		throw new Error(`Degree must be an integer 1–7: ${degree}`);
	}
}
