import type { Composition, MusicEvent } from "./compositions";

export type RandomSource = () => number;

interface NocturneKey {
	mode: "major" | "minor";
	name: string;
	tonicPc: number;
}

interface NocturneChord {
	bassMidi: number;
	bassPc: number;
	degree: string;
	triadPcs: readonly number[];
}

export interface NocturneResult extends Composition {
	key: NocturneKey;
	progression: readonly NocturneChord[];
	sections: {
		aBars: number;
		aPrimeBars: number;
		bBars: number;
		tagBars: number;
	};
}

interface KeyOption {
	bass: number;
	mode: "major" | "minor";
	name: string;
	tonicPc: number;
}

const KEYS: readonly KeyOption[] = [
	{ bass: 39, mode: "major", name: "Eb major", tonicPc: 3 },
	{ bass: 37, mode: "major", name: "Db major", tonicPc: 1 },
	{ bass: 34, mode: "major", name: "Bb major", tonicPc: 10 },
	{ bass: 36, mode: "minor", name: "C minor", tonicPc: 0 },
	{ bass: 29, mode: "minor", name: "F minor", tonicPc: 5 },
];

const MELODY_LOW = 65;
const MELODY_HIGH = 84;
const MELODY_OCTAVE_LOW = 72;
const MELODY_OCTAVE_HIGH = 83;
const BASS_LOW = 29;
const BASS_HIGH = 39;
const UPPER_LOW = 48;
const UPPER_HIGH = 64;

export function createSeededRandom(seed: number): RandomSource {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

export function rubatoOffset(bar: number, totalBars: number): number {
	return 0.05 * Math.sin((2 * Math.PI * bar) / totalBars);
}

export function composeNocturne(
	random: RandomSource = Math.random,
): NocturneResult {
	const keyOption = pick(random, KEYS);
	const key: NocturneKey = {
		mode: keyOption.mode,
		name: keyOption.name,
		tonicPc: keyOption.tonicPc,
	};
	const tempo = 50 + Math.floor(random() * 15);
	const aBars = 8 + Math.floor(random() * 5);
	const bBars = 8;
	const aPrimeBars = aBars;
	const tagBars = 2 + Math.floor(random() * 3);
	const aProgression = buildAProgression(key, aBars);
	const bProgression = buildBProgression(key);
	const tagProgression = buildTagProgression(key, tagBars);
	const progression = [
		...aProgression,
		...bProgression,
		...aProgression.map((chord) => ({ ...chord })),
		...tagProgression,
	];
	const totalBars = aBars + bBars + aPrimeBars + tagBars;
	const beats = totalBars * 4;
	const events: MusicEvent[] = [];
	renderLeftHand(events, progression, totalBars);
	renderCantabile(events, key, progression, random, {
		aBars,
		bBars,
		tagBars,
		totalBars,
	});
	return {
		beats,
		events,
		key,
		progression,
		sections: { aBars, aPrimeBars, bBars, tagBars },
		tempo,
	};
}

function buildAProgression(key: NocturneKey, bars: number): NocturneChord[] {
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

function antecedentMajor(length: number): string[] {
	switch (length) {
		case 4:
			return ["I", "vi", "ii", "V"];
		case 5:
			return ["I", "vi", "IV", "ii", "V"];
		default:
			return ["I", "vi", "I", "IV", "ii", "V"];
	}
}

function antecedentMinor(length: number): string[] {
	switch (length) {
		case 4:
			return ["i", "VI", "iio", "V"];
		case 5:
			return ["i", "VI", "iv", "iio", "V"];
		default:
			return ["i", "VI", "i", "iv", "iio", "V"];
	}
}

function consequentMajor(length: number): string[] {
	switch (length) {
		case 4:
			return ["I", "IV", "V", "I"];
		case 5:
			return ["I", "vi", "cad64", "V", "I"];
		default:
			return ["I", "vi", "IV", "cad64", "V", "I"];
	}
}

function consequentMinor(length: number): string[] {
	switch (length) {
		case 4:
			return ["i", "iv", "V", "i"];
		case 5:
			return ["i", "VI", "cad64", "V", "i"];
		default:
			return ["i", "VI", "iv", "cad64", "V", "i"];
	}
}

function buildBProgression(key: NocturneKey): NocturneChord[] {
	const degrees =
		key.mode === "major"
			? ["vi", "V/vi", "vi", "IV", "V/V", "cad64", "V", "V"]
			: ["III", "V/III", "III", "iv", "V", "cad64", "V", "V"];
	return degrees.map((degree) => chordFor(key, degree));
}

function buildTagProgression(key: NocturneKey, bars: number): NocturneChord[] {
	const tonic = key.mode === "major" ? "I" : "i";
	const subdominant = key.mode === "major" ? "IV" : "iv";
	let degrees: string[];
	if (bars === 2) {
		degrees = ["V", tonic];
	} else if (bars === 3) {
		degrees = ["cad64", "V", tonic];
	} else {
		degrees = [tonic, subdominant, "V", tonic];
	}
	return degrees.map((degree) => chordFor(key, degree));
}

function chordFor(key: NocturneKey, degree: string): NocturneChord {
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
	degree: string,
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
		default:
			throw new Error(`Unknown nocturne degree: ${degree}`);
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

function renderLeftHand(
	events: MusicEvent[],
	progression: readonly NocturneChord[],
	totalBars: number,
): void {
	for (const [bar, chord] of progression.entries()) {
		const offset = rubatoOffset(bar, totalBars);
		const upper = upperTones(chord.triadPcs);
		const pattern = [upper[0], upper[1], upper[2], upper[1]] as const;
		for (let slot = 0; slot < 12; slot += 1) {
			const time = bar * 4 + slot / 3 + offset;
			const downbeat = slot === 0;
			const beatStart = slot % 3 === 0;
			if (downbeat) {
				events.push({
					duration: 2,
					kind: "tone",
					midi: chord.bassMidi,
					time,
					velocity: 0.4,
					voice: "bass",
				});
			} else {
				const midi = pattern[(slot - 1) % pattern.length] as number;
				events.push({
					duration: 1.2,
					kind: "tone",
					midi,
					time,
					velocity: beatStart ? 0.34 : 0.3,
					voice: "bass",
				});
			}
		}
	}
}

function renderCantabile(
	events: MusicEvent[],
	key: NocturneKey,
	progression: readonly NocturneChord[],
	random: RandomSource,
	sections: {
		aBars: number;
		bBars: number;
		tagBars: number;
		totalBars: number;
	},
): void {
	const total = progression.length;
	const antecedentLength = Math.ceil(sections.aBars / 2);
	const aAntecedentEnd = antecedentLength - 1;
	const aEnd = sections.aBars - 1;
	const bEnd = sections.aBars + sections.bBars - 1;
	const aPrimeStart = sections.aBars + sections.bBars;
	const aPrimeEnd = aPrimeStart + sections.aBars - 1;
	const tagStart = aPrimeEnd + 1;
	const tagEnd = total - 1;
	const tagDominant = tagEnd - 1;
	const fixed = new Map<number, number>();
	fixed.set(0, tonicMelody(key));
	fixed.set(aAntecedentEnd, scaleMelody(key, 2));
	fixed.set(aEnd, tonicMelody(key));
	fixed.set(bEnd, leadingMelody(key));
	fixed.set(tagDominant, leadingMelody(key));
	fixed.set(tagEnd, tonicMelody(key));
	const structural = new Map<number, number>();
	let previous = tonicMelody(key);
	for (let bar = 0; bar < total; bar += 1) {
		const chord = progression[bar] as NocturneChord;
		let midi: number;
		if (bar >= aPrimeStart && bar <= aPrimeEnd) {
			const sourceBar = bar - aPrimeStart;
			midi =
				structural.get(sourceBar) ?? nearestChordTone(chord.triadPcs, previous);
		} else if (fixed.has(bar)) {
			midi = fixed.get(bar) as number;
		} else {
			midi = nearestChordTone(chord.triadPcs, previous);
		}
		structural.set(bar, midi);
		previous = midi;
	}
	// Tag opening repeats the tonic when it prolongs the close.
	for (let bar = tagStart; bar < tagDominant; bar += 1) {
		const tagChord = progression[bar] as NocturneChord;
		if (tagChord.degree === "I" || tagChord.degree === "i") {
			structural.set(bar, tonicMelody(key));
		}
	}
	const breathBars = new Set<number>([
		aAntecedentEnd,
		aEnd,
		bEnd,
		aPrimeStart + antecedentLength - 1,
		aPrimeEnd,
		tagDominant,
		tagEnd,
	]);
	const phraseOf = (bar: number): { start: number; length: number } => {
		if (bar < sections.aBars) {
			return { length: sections.aBars, start: 0 };
		}
		if (bar < sections.aBars + sections.bBars) {
			return { length: sections.bBars, start: sections.aBars };
		}
		if (bar <= aPrimeEnd) {
			return { length: sections.aBars, start: aPrimeStart };
		}
		return { length: sections.tagBars, start: tagStart };
	};
	const archVelocity = (bar: number, base: number, span: number): number => {
		const phrase = phraseOf(bar);
		const position =
			phrase.length <= 1 ? 0.5 : (bar - phrase.start) / (phrase.length - 1);
		return base + span * Math.sin(Math.PI * position);
	};
	for (let bar = 0; bar < total; bar += 1) {
		const offset = rubatoOffset(bar, sections.totalBars);
		const midi = structural.get(bar) as number;
		const breath = breathBars.has(bar);
		events.push({
			duration: breath ? 2 : 3,
			kind: "tone",
			midi,
			time: bar * 4 + offset,
			velocity: bar === tagEnd ? 0.62 : archVelocity(bar, 0.58, 0.07),
			voice: "lead",
		});
		if (!breath && bar < tagStart) {
			const next = structural.get(bar + 1) as number;
			const passing = passingTone(key, midi, next);
			events.push({
				duration: 1.5,
				kind: "tone",
				midi: passing,
				time: bar * 4 + 2 + offset,
				velocity: archVelocity(bar, 0.52, 0.05),
				voice: "lead",
			});
		}
	}
	for (let bar = aPrimeStart + 1; bar < aPrimeEnd; bar += 1) {
		if (breathBars.has(bar)) {
			continue;
		}
		const midi = structural.get(bar) as number;
		const next = structural.get(bar + 1) as number;
		const offset = rubatoOffset(bar, sections.totalBars);
		const choice = random();
		if (choice < 0.3) {
			ornamentTurn(events, key, bar, offset, midi);
		} else if (choice < 0.6) {
			ornamentMordent(events, key, bar, offset, midi);
		} else if (choice < 0.8) {
			ornamentFioritura(events, key, bar, offset, midi, next);
		} else {
			ornamentAppoggiatura(events, key, bar, next);
		}
	}
}

function ornamentTurn(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	main: number,
): void {
	const upper = diatonicNeighbor(key, main, 1);
	const lower = diatonicNeighbor(key, main, -1);
	const base = bar * 4 + offset;
	const notes = [upper, main, lower, main];
	const times = [0.1, 0.2, 0.3, 0.4];
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration: 0.1,
			kind: "tone",
			midi,
			time: base + (times[index] as number),
			velocity: 0.5,
			voice: "lead",
		});
	}
}

function ornamentMordent(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	main: number,
): void {
	const upper = diatonicNeighbor(key, main, 1);
	const base = bar * 4 + offset;
	const notes = [upper, main];
	const times = [0.12, 0.24];
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration: 0.12,
			kind: "tone",
			midi,
			time: base + (times[index] as number),
			velocity: 0.5,
			voice: "lead",
		});
	}
}

function ornamentFioritura(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	from: number,
	toward: number,
): void {
	// Step from the current structural pitch toward the next one, stopping
	// at the diatonic neighbor before it, so the run always resolves
	// stepwise into the next downbeat instead of overshooting it.
	const step: 1 | -1 = toward >= from ? 1 : -1;
	const back: 1 | -1 = step === 1 ? -1 : 1;
	const target = diatonicNeighbor(key, toward, back);
	const notes: number[] = [];
	let pitch = from;
	for (let s = 0; s < 4; s += 1) {
		const nextPitch = diatonicNeighbor(key, pitch, step);
		if (step === 1 ? nextPitch > target : nextPitch < target) {
			break;
		}
		notes.push(nextPitch);
		pitch = nextPitch;
		if (pitch === target) {
			break;
		}
	}
	if (notes.length === 0) {
		notes.push(diatonicNeighbor(key, from, 1), diatonicNeighbor(key, from, -1));
	}
	const base = bar * 4 + 2 + offset;
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration: 0.12,
			kind: "tone",
			midi,
			time: base + 0.15 * (index + 1),
			velocity: 0.5,
			voice: "lead",
		});
	}
}

function ornamentAppoggiatura(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	next: number,
): void {
	const grace = diatonicNeighbor(key, next, 1);
	// Anchor to the integer downbeat so the grace never crosses into the
	// next beat even when rubato pushes the resolution late.
	const time = (bar + 1) * 4 - 0.25;
	events.push({
		duration: 0.2,
		kind: "tone",
		midi: grace,
		time,
		velocity: 0.52,
		voice: "lead",
	});
}

function passingTone(key: NocturneKey, from: number, to: number): number {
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

function diatonicNeighbor(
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

function isDiatonic(key: NocturneKey, midi: number): boolean {
	const steps =
		key.mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
	return steps.includes((midiPc(midi) - key.tonicPc + 12) % 12);
}

function tonicMelody(key: NocturneKey): number {
	return melodyMidiForPc(key.tonicPc);
}

function leadingMelody(key: NocturneKey): number {
	// Voice one semitone below the tonic so the authentic resolution steps
	// up instead of leaping a seventh down to a low tonic octave.
	return tonicMelody(key) - 1;
}

function scaleMelody(key: NocturneKey, steps: number): number {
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

function nearestChordTone(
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

function upperTones(triadPcs: readonly number[]): [number, number, number] {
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

function pick<T>(random: RandomSource, items: readonly T[]): T {
	const item = items[Math.floor(random() * items.length)];
	if (item === undefined) {
		throw new Error("Empty pick");
	}
	return item;
}
