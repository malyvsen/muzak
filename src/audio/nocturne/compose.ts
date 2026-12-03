import { clampVelocity, subtleLift } from "../balance";
import type { Composition, MusicEvent } from "../compositions";
import {
	createRandomSource,
	pickFrom,
	type RandomSource,
	randomSeed,
} from "../rng";
import {
	buildChromaticApproach,
	buildChromaticTurn,
	buildDoubleThird,
	buildFiorituraRun,
	buildTrill,
} from "./ornaments";
import {
	buildAProgression,
	buildBProgression,
	buildTagProgression,
	diatonicNeighbor,
	KEYS,
	leadingMelody,
	NOCTURNE_A_BARS_MAX,
	NOCTURNE_A_BARS_MIN,
	NOCTURNE_B_BARS,
	NOCTURNE_TAG_BARS_MAX,
	NOCTURNE_TAG_BARS_MIN,
	NOCTURNE_TEMPO_MAX,
	NOCTURNE_TEMPO_MIN,
	type NocturneChord,
	type NocturneKey,
	nearestChordTone,
	passingTone,
	scaleMelody,
	tonicMelody,
	upperTones,
} from "./theory";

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

export function rubatoOffset(bar: number, totalBars: number): number {
	return 0.05 * Math.sin((2 * Math.PI * bar) / totalBars);
}

export function composeNocturne(seed: number = randomSeed()): NocturneResult {
	const random = createRandomSource(seed);
	const key = pickFrom(random, KEYS);
	const bassLift = subtleLift(random);
	const leadLift = subtleLift(random);
	const tempo =
		NOCTURNE_TEMPO_MIN +
		Math.floor(random() * (NOCTURNE_TEMPO_MAX - NOCTURNE_TEMPO_MIN + 1));
	const aBars =
		NOCTURNE_A_BARS_MIN +
		Math.floor(random() * (NOCTURNE_A_BARS_MAX - NOCTURNE_A_BARS_MIN + 1));
	const bBars = NOCTURNE_B_BARS;
	const aPrimeBars = aBars;
	const tagBars =
		NOCTURNE_TAG_BARS_MIN +
		Math.floor(random() * (NOCTURNE_TAG_BARS_MAX - NOCTURNE_TAG_BARS_MIN + 1));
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
	renderLeftHand(events, progression, totalBars, bassLift);
	renderCantabile(events, key, progression, random, {
		aBars,
		bBars,
		leadLift,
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

function renderLeftHand(
	events: MusicEvent[],
	progression: readonly NocturneChord[],
	totalBars: number,
	bassLift: number,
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
					velocity: clampVelocity(0.36 * bassLift),
					voice: "bass",
				});
			} else {
				const midi = pattern[(slot - 1) % pattern.length] as number;
				events.push({
					duration: 1.2,
					kind: "tone",
					midi,
					time,
					velocity: clampVelocity((beatStart ? 0.28 : 0.26) * bassLift),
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
		leadLift: number;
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
			velocity: clampVelocity(
				(bar === tagEnd ? 0.64 : archVelocity(bar, 0.62, 0.07)) *
					sections.leadLift,
			),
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
				velocity: clampVelocity(
					archVelocity(bar, 0.56, 0.05) * sections.leadLift,
				),
				voice: "lead",
			});
		}
	}
	// Skeleton bars improvise lightly: A keeps the tune nearly bare, B
	// invites slightly more chromatic color on its secondary dominants.
	const skeletonRate = (bar: number): number | null => {
		if (breathBars.has(bar)) {
			return null;
		}
		if (bar < sections.aBars) {
			return 0.25;
		}
		if (bar < sections.aBars + sections.bBars) {
			return 1 / 3;
		}
		return null;
	};
	for (let bar = 0; bar < aPrimeStart; bar += 1) {
		const rate = skeletonRate(bar);
		if (rate === null || random() >= rate) {
			continue;
		}
		const midi = structural.get(bar) as number;
		const next = structural.get(bar + 1) as number;
		const offset = rubatoOffset(bar, sections.totalBars);
		const choice = random();
		if (choice < 1 / 3) {
			ornamentTurn(events, key, bar, offset, midi, sections.leadLift);
		} else if (choice < 2 / 3) {
			ornamentMordent(events, key, bar, offset, midi, sections.leadLift);
		} else {
			ornamentAppoggiatura(events, key, bar, next, sections.leadLift);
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
		if (choice < 0.2) {
			ornamentTurn(events, key, bar, offset, midi, sections.leadLift);
		} else if (choice < 0.4) {
			ornamentMordent(events, key, bar, offset, midi, sections.leadLift);
		} else if (choice < 0.55) {
			ornamentFioritura(
				events,
				key,
				bar,
				offset,
				midi,
				next,
				sections.leadLift,
			);
		} else if (choice < 0.67) {
			ornamentAppoggiatura(events, key, bar, next, sections.leadLift);
		} else if (choice < 0.77) {
			ornamentTrill(events, key, bar, offset, midi, sections.leadLift);
		} else if (choice < 0.85) {
			if (random() < 0.5) {
				ornamentChromaticTurn(
					events,
					key,
					bar,
					offset,
					midi,
					sections.leadLift,
				);
			} else {
				ornamentChromaticApproach(
					events,
					key,
					bar,
					offset,
					midi,
					next,
					random() < 0.5 ? 1 : 2,
					sections.leadLift,
				);
			}
		} else if (choice < 0.9) {
			ornamentDoubleThird(events, key, bar, next, sections.leadLift);
		} else {
			const noteCount = 5 + Math.floor(random() * 7);
			ornamentLongFioritura(
				events,
				key,
				bar,
				offset,
				midi,
				next,
				noteCount,
				sections.leadLift,
			);
		}
	}
	// Closing cadenza flourish: one run across beats 3–4 of the tag
	// dominant, resolving stepwise into the final tonic downbeat. Short
	// tags only have room for a compact run; longer tags allow a full one.
	{
		const from = structural.get(tagDominant) as number;
		const toward = structural.get(tagEnd) as number;
		const offset = rubatoOffset(tagDominant, sections.totalBars);
		const noteCount =
			sections.tagBars <= 2
				? 4 + Math.floor(random() * 2)
				: 5 + Math.floor(random() * 7);
		ornamentTagCadenza(
			events,
			key,
			tagDominant,
			offset,
			from,
			toward,
			noteCount,
			sections.leadLift,
		);
	}
}

function ornamentTurn(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	main: number,
	leadLift: number,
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
			velocity: clampVelocity(0.54 * leadLift),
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
	leadLift: number,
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
			velocity: clampVelocity(0.54 * leadLift),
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
	leadLift: number,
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
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

function ornamentLongFioritura(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	from: number,
	toward: number,
	noteCount: number,
	leadLift: number,
): void {
	emitBeatThreeRun(
		events,
		buildFiorituraRun(key, from, toward, noteCount),
		bar,
		offset,
		leadLift,
	);
}

function ornamentChromaticApproach(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	from: number,
	toward: number,
	chromaticNotes: 1 | 2,
	leadLift: number,
): void {
	emitBeatThreeRun(
		events,
		buildChromaticApproach(key, from, toward, chromaticNotes),
		bar,
		offset,
		leadLift,
	);
}

// Long beat-3 runs share one subdivision: the whole run spans 0.75 of a
// beat, so even 11 notes stay clear of the next integer boundary whatever
// the rubato offset (±0.05) is.
function emitBeatThreeRun(
	events: MusicEvent[],
	notes: number[],
	bar: number,
	offset: number,
	leadLift: number,
): void {
	const base = bar * 4 + 2 + offset;
	const spacing = 0.75 / notes.length;
	const duration = Math.min(0.09, spacing * 0.75);
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration,
			kind: "tone",
			midi,
			time: base + spacing * (index + 1),
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

function ornamentTrill(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	main: number,
	leadLift: number,
): void {
	const base = bar * 4 + offset;
	const notes = buildTrill(key, main);
	const times = [0.1, 0.2, 0.3, 0.4, 0.5];
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration: 0.09,
			kind: "tone",
			midi,
			time: base + (times[index] as number),
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

function ornamentChromaticTurn(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	main: number,
	leadLift: number,
): void {
	const base = bar * 4 + offset;
	const notes = buildChromaticTurn(key, main);
	const times = [0.1, 0.2, 0.3, 0.4];
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration: 0.1,
			kind: "tone",
			midi,
			time: base + (times[index] as number),
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

function ornamentDoubleThird(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	next: number,
	leadLift: number,
): void {
	const [upper, lower] = buildDoubleThird(key, next);
	// Anchor to the integer downbeat like the single appoggiatura; the lead
	// is polyphonic, so both third tones sound together.
	const time = (bar + 1) * 4 - 0.25;
	for (const midi of [upper, lower]) {
		events.push({
			duration: 0.2,
			kind: "tone",
			midi,
			time,
			velocity: clampVelocity(0.56 * leadLift),
			voice: "lead",
		});
	}
}

// The closing flourish splits its run across beats 3 and 4 so neither
// group crosses an integer boundary whatever the rubato offset is; the
// beat-4 group still ends strictly before the final tonic downbeat.
function ornamentTagCadenza(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	offset: number,
	from: number,
	toward: number,
	noteCount: number,
	leadLift: number,
): void {
	const notes = buildFiorituraRun(key, from, toward, noteCount);
	const first = notes.slice(0, Math.ceil(notes.length / 2));
	emitRunGroup(events, first, bar * 4 + 2 + offset, leadLift);
	emitRunGroup(
		events,
		notes.slice(first.length),
		bar * 4 + 3 + offset,
		leadLift,
	);
}

function emitRunGroup(
	events: MusicEvent[],
	notes: number[],
	base: number,
	leadLift: number,
): void {
	const spacing = 0.75 / notes.length;
	const duration = Math.min(0.09, spacing * 0.75);
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration,
			kind: "tone",
			midi,
			time: base + spacing * (index + 1),
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

function ornamentAppoggiatura(
	events: MusicEvent[],
	key: NocturneKey,
	bar: number,
	next: number,
	leadLift: number,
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
		velocity: clampVelocity(0.56 * leadLift),
		voice: "lead",
	});
}
