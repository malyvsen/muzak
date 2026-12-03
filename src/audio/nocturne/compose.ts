import { clampVelocity, subtleLift } from "../balance";
import type { Composition, MusicEvent, TempoPoint } from "../compositions";
import {
	createRandomSource,
	createRng,
	nextFloat,
	pickFrom,
	type RandomSource,
	randomSeed,
} from "../rng";
import {
	buildChromaticApproach,
	buildChromaticTurn,
	buildDoubleThird,
	buildFiorituraRun,
	buildMordent,
	buildShortFioritura,
	buildTrill,
	buildTurn,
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
	const tempoMap = nocturneTempoMap(seed, tempo, { aBars, bBars, tagBars });
	return {
		beats,
		events,
		key,
		progression,
		sections: { aBars, aPrimeBars, bBars, tagBars },
		tempo,
		tempoMap,
	};
}

// Tempo arch forked from the seed so note pitches and rhythms stay stable:
// mid-phrase push through A into a contrasting B, breath-bar ease back to
// nominal at the tag, final tag downbeat beaten at a seeded 0.7–0.8x with a
// 38 BPM floor.
function nocturneTempoMap(
	seed: number,
	tempo: number,
	sections: { aBars: number; bBars: number; tagBars: number },
): TempoPoint[] {
	const totalBars = sections.aBars * 2 + sections.bBars + sections.tagBars;
	const fork = createRng((seed ^ 0x9e3779b9) >>> 0);
	const pushAStep = nextFloat(fork);
	const pushA = 0.02 + pushAStep.value * 0.03;
	const pushBStep = nextFloat(pushAStep.rng);
	const pushB = 0.01 + pushBStep.value * 0.02;
	const rallStep = nextFloat(pushBStep.rng);
	const ratio = 0.7 + rallStep.value * 0.1;
	return [
		{ beat: 0, tempo },
		{
			beat: sections.aBars * 4,
			tempo: Math.min(tempo * (1 + pushA), NOCTURNE_TEMPO_MAX + 4),
		},
		{
			beat: (sections.aBars + sections.bBars) * 4,
			tempo: Math.min(tempo * (1 + pushB), NOCTURNE_TEMPO_MAX + 4),
		},
		{ beat: (totalBars - sections.tagBars) * 4, tempo },
		{
			beat: (totalBars - 1) * 4,
			tempo: Math.max(38, tempo * ratio),
		},
	];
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
	decorateSkeleton(events, key, structural, breathBars, random, {
		aBars: sections.aBars,
		bBars: sections.bBars,
		leadLift: sections.leadLift,
		totalBars: sections.totalBars,
	});
	decorateReprise(events, key, structural, breathBars, random, {
		aPrimeEnd,
		aPrimeStart,
		leadLift: sections.leadLift,
		totalBars: sections.totalBars,
	});
	decorateTag(events, key, structural, random, {
		leadLift: sections.leadLift,
		tagBars: sections.tagBars,
		tagDominant,
		tagEnd,
		totalBars: sections.totalBars,
	});
}

// Skeleton bars improvise lightly: A keeps the tune nearly bare, B
// invites slightly more chromatic color on its secondary dominants.
function decorateSkeleton(
	events: MusicEvent[],
	key: NocturneKey,
	structural: ReadonlyMap<number, number>,
	breathBars: ReadonlySet<number>,
	random: RandomSource,
	sections: {
		aBars: number;
		bBars: number;
		leadLift: number;
		totalBars: number;
	},
): void {
	const rate = (bar: number): number => {
		if (breathBars.has(bar)) {
			return 0;
		}
		if (bar < sections.aBars) {
			return 0.25;
		}
		if (bar < sections.aBars + sections.bBars) {
			return 1 / 3;
		}
		return 0;
	};
	for (let bar = 0; bar < sections.aBars + sections.bBars; bar += 1) {
		const probability = rate(bar);
		if (probability === 0 || random() >= probability) {
			continue;
		}
		const midi = structural.get(bar) as number;
		const next = structural.get(bar + 1) as number;
		const base = bar * 4 + rubatoOffset(bar, sections.totalBars);
		const choice = random();
		if (choice < 1 / 3) {
			emitGraceNotes(
				events,
				buildTurn(key, midi),
				base,
				[0.1, 0.2, 0.3, 0.4],
				0.1,
				sections.leadLift,
			);
		} else if (choice < 2 / 3) {
			emitGraceNotes(
				events,
				buildMordent(key, midi),
				base,
				[0.12, 0.24],
				0.12,
				sections.leadLift,
			);
		} else {
			emitPreDownbeat(
				events,
				[diatonicNeighbor(key, next, 1)],
				bar,
				sections.leadLift,
			);
		}
	}
}

// The reprise keeps the skeleton but improvises over it: small graces
// most bars, with an occasional long run or chromatic color.
function decorateReprise(
	events: MusicEvent[],
	key: NocturneKey,
	structural: ReadonlyMap<number, number>,
	breathBars: ReadonlySet<number>,
	random: RandomSource,
	sections: {
		aPrimeEnd: number;
		aPrimeStart: number;
		leadLift: number;
		totalBars: number;
	},
): void {
	for (let bar = sections.aPrimeStart + 1; bar < sections.aPrimeEnd; bar += 1) {
		if (breathBars.has(bar)) {
			continue;
		}
		const midi = structural.get(bar) as number;
		const next = structural.get(bar + 1) as number;
		const offset = rubatoOffset(bar, sections.totalBars);
		const base = bar * 4 + offset;
		const choice = random();
		if (choice < 0.2) {
			emitGraceNotes(
				events,
				buildTurn(key, midi),
				base,
				[0.1, 0.2, 0.3, 0.4],
				0.1,
				sections.leadLift,
			);
		} else if (choice < 0.4) {
			emitGraceNotes(
				events,
				buildMordent(key, midi),
				base,
				[0.12, 0.24],
				0.12,
				sections.leadLift,
			);
		} else if (choice < 0.55) {
			const run = buildShortFioritura(key, midi, next);
			emitGraceNotes(
				events,
				run,
				bar * 4 + 2 + offset,
				run.map((_, index) => 0.15 * (index + 1)),
				0.12,
				sections.leadLift,
			);
		} else if (choice < 0.67) {
			emitPreDownbeat(
				events,
				[diatonicNeighbor(key, next, 1)],
				bar,
				sections.leadLift,
			);
		} else if (choice < 0.77) {
			emitGraceNotes(
				events,
				buildTrill(key, midi),
				base,
				[0.1, 0.2, 0.3, 0.4, 0.5],
				0.09,
				sections.leadLift,
			);
		} else if (choice < 0.85) {
			if (random() < 0.5) {
				emitGraceNotes(
					events,
					buildChromaticTurn(key, midi),
					base,
					[0.1, 0.2, 0.3, 0.4],
					0.1,
					sections.leadLift,
				);
			} else {
				emitRun(
					events,
					buildChromaticApproach(key, midi, next, random() < 0.5 ? 1 : 2),
					bar * 4 + 2 + offset,
					sections.leadLift,
				);
			}
		} else if (choice < 0.9) {
			emitPreDownbeat(
				events,
				buildDoubleThird(key, next),
				bar,
				sections.leadLift,
			);
		} else {
			const noteCount = 5 + Math.floor(random() * 7);
			emitRun(
				events,
				buildFiorituraRun(key, midi, next, noteCount),
				bar * 4 + 2 + offset,
				sections.leadLift,
			);
		}
	}
}

// Closing cadenza flourish: one run across beats 3–4 of the tag
// dominant, resolving stepwise into the final tonic downbeat. Short
// tags only have room for a compact run; longer tags allow a full one.
function decorateTag(
	events: MusicEvent[],
	key: NocturneKey,
	structural: ReadonlyMap<number, number>,
	random: RandomSource,
	sections: {
		leadLift: number;
		tagBars: number;
		tagDominant: number;
		tagEnd: number;
		totalBars: number;
	},
): void {
	const from = structural.get(sections.tagDominant) as number;
	const toward = structural.get(sections.tagEnd) as number;
	const offset = rubatoOffset(sections.tagDominant, sections.totalBars);
	const noteCount =
		sections.tagBars <= 2
			? 4 + Math.floor(random() * 2)
			: 5 + Math.floor(random() * 7);
	const notes = buildFiorituraRun(key, from, toward, noteCount);
	const first = notes.slice(0, Math.ceil(notes.length / 2));
	// Split across beats 3 and 4 so neither group crosses an integer
	// boundary whatever the rubato offset is; the beat-4 group still ends
	// strictly before the final tonic downbeat.
	emitRun(
		events,
		first,
		sections.tagDominant * 4 + 2 + offset,
		sections.leadLift,
	);
	emitRun(
		events,
		notes.slice(first.length),
		sections.tagDominant * 4 + 3 + offset,
		sections.leadLift,
	);
}

function emitGraceNotes(
	events: MusicEvent[],
	notes: readonly number[],
	base: number,
	offsets: readonly number[],
	duration: number,
	leadLift: number,
): void {
	for (const [index, midi] of notes.entries()) {
		events.push({
			duration,
			kind: "tone",
			midi,
			time: base + (offsets[index] as number),
			velocity: clampVelocity(0.54 * leadLift),
			voice: "lead",
		});
	}
}

// Long runs share one subdivision: the whole run spans 0.75 of a beat,
// so even 11 notes stay clear of the next integer boundary whatever the
// rubato offset (±0.05) is.
function emitRun(
	events: MusicEvent[],
	notes: readonly number[],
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

function emitPreDownbeat(
	events: MusicEvent[],
	notes: readonly number[],
	bar: number,
	leadLift: number,
): void {
	// Anchored to the integer downbeat so the grace never crosses into the
	// next beat even when rubato pushes the resolution late. The lead is
	// polyphonic, so a double-third sounds both tones together.
	const time = (bar + 1) * 4 - 0.25;
	for (const midi of notes) {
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
