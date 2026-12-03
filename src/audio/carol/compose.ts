import { clampVelocity, subtleLift } from "../balance";
import {
	type Composition,
	type MusicEvent,
	orderEventsByTime,
} from "../compositions";
import { createRandomSource, type RandomSource, randomSeed } from "../rng";
import { type CarolCharacter, carolCharacter } from "./character";
import {
	CAROLS,
	type CarolArchetype,
	type CarolDesign,
	type CarolKey,
	type CarolMode,
	type CarolMotif,
	type CarolSelection,
	headBeatsFor,
	motifHead,
	motifTail,
	pickCarols,
	sampleDesign,
	sampleKeys,
	tailBeatsFor,
	transpose,
} from "./theory";

export interface CarolResult extends Composition {
	archetype: CarolArchetype;
	design: CarolDesign;
	key: CarolKey;
	sections: {
		aBars: number;
		aPrimeBars: number;
		bBars: number;
		tagBars: number;
	};
	seed: number;
	selection: CarolSelection;
	tonics: {
		middleBass: number;
		middleLead: number;
		outerBass: number;
		outerLead: number;
	};
}

const MAJOR_SCALE_PCS = [0, 2, 4, 5, 7, 9, 11];

// Natural minor plus its leading tone, so stepwise passing tones and raised
// sevenths both count as diatonic for minor carols.
const MINOR_SCALE_PCS = [0, 2, 3, 5, 7, 8, 10, 11];

// Notes per bar for the outer figuration: turbulent outer runs every
// sixteenth, danced outer every eighth, sustained outer every quarter.
const OUTER_STEPS: Record<CarolArchetype, number> = {
	cradleFrame: 4,
	danceFrame: 8,
	stormFrame: 16,
};

export function composeCarol(
	seed: number = randomSeed(),
	selectionOverride?: CarolSelection,
): CarolResult {
	const random = createRandomSource(seed);
	const selection = selectionOverride ?? pickCarols(random);
	const protagonistMotif = CAROLS[selection.protagonist] as CarolMotif;
	const character = carolCharacter(protagonistMotif);
	const key = sampleKeys(random, protagonistMotif.mode, character);
	const design = sampleDesign(random, character);
	const { aBars, bBars, tagBars, tempo, archetype } = design;
	const bassLift = subtleLift(random);
	const leadLift = subtleLift(random);
	const tonics: CarolResult["tonics"] = {
		middleBass: midiForPc(key.middlePc, 41),
		middleLead: midiForPc(key.middlePc, 62),
		outerBass: midiForPc(key.outerPc, 33),
		outerLead: midiForPc(key.outerPc, 60),
	};
	const sections: CarolResult["sections"] = {
		aBars,
		aPrimeBars: aBars,
		bBars,
		tagBars,
	};
	const bStart = aBars;
	const aPrimeStart = bStart + bBars;
	const tagStart = aPrimeStart + aBars;
	const totalBars = tagStart + tagBars;
	const events: MusicEvent[] = [];
	const churnBase = deriveChurnBase(character);
	const rootCycle = deriveRootCycle(character);
	const outerVel = deriveOuterVelocities(character);
	const middleVel = deriveMiddleVelocities(character);
	const headBeats = headBeatsFor(aBars);
	const tailBeats = tailBeatsFor(aBars);
	renderOuterBass(events, 0, aBars, tonics.outerBass, bassLift, {
		archetype,
		churnBase,
		downbeatVelocity: outerVel.downbeat,
		rootCycle,
		velocity: outerVel.bass,
	});
	renderOuterLead(
		events,
		0,
		aBars,
		tonics.outerLead,
		leadLift,
		protagonistMotif,
		{
			archetype,
			headBeats,
			leadVelocity: outerVel.lead,
			quoteBar: Math.floor(aBars / 2),
			quoteVelocity: outerVel.quote,
			rootCycle,
		},
	);
	renderMiddle(
		events,
		bStart,
		bBars,
		protagonistMotif,
		tonics,
		{ bassLift, leadLift },
		random,
		{
			archetype,
			bassVelocity: middleVel.bass,
			character,
			leadVelocity: middleVel.lead,
		},
	);
	renderOuterBass(events, aPrimeStart, aBars, tonics.outerBass, bassLift, {
		archetype,
		churnBase,
		downbeatVelocity: outerVel.downbeat,
		rootCycle,
		velocity: outerVel.bass,
	});
	renderReprise(
		events,
		aPrimeStart,
		aBars,
		tonics.outerLead,
		leadLift,
		protagonistMotif,
		{
			archetype,
			leadVelocity: outerVel.lead,
			quoteVelocity: outerVel.quote,
			rootCycle,
			tailBeats,
		},
	);
	renderTag(
		events,
		tagStart,
		tagBars,
		tonics,
		{ bassLift, leadLift },
		character,
	);
	return {
		archetype: design.archetype,
		beats: totalBars * 4,
		design,
		events: orderEventsByTime(events),
		key,
		sections,
		seed,
		selection,
		tonics,
		tempo,
	};
}

function renderOuterBass(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	opts: {
		archetype: CarolArchetype;
		churnBase: readonly number[];
		downbeatVelocity: number;
		rootCycle: readonly number[];
		velocity: number;
	},
): void {
	const churnFull = expandChurnFull(opts.churnBase);
	const steps = OUTER_STEPS[opts.archetype];
	for (let bar = 0; bar < bars; bar += 1) {
		const root = outerBassRootAt(tonic, opts.rootCycle, bar);
		for (let step = 0; step < steps; step += 1) {
			const time = (startBar + bar) * 4 + step * (4 / steps);
			const offset = outerBassOffsetAt(
				opts.archetype,
				opts.churnBase,
				churnFull,
				step,
			);
			if (opts.archetype === "stormFrame") {
				const downbeat = step === 0;
				events.push({
					duration: downbeat ? 0.3 : 0.22,
					kind: "tone",
					midi: root + offset,
					time,
					velocity: clampVelocity(
						(downbeat ? opts.downbeatVelocity : opts.velocity) * lift,
					),
					voice: "bass",
				});
			} else if (opts.archetype === "danceFrame") {
				events.push({
					duration: 0.4,
					kind: "tone",
					midi: root + offset,
					time,
					velocity: clampVelocity(opts.velocity * lift),
					voice: "bass",
				});
			} else {
				events.push({
					duration: 0.9,
					kind: "tone",
					midi: root + offset,
					time,
					velocity: clampVelocity(opts.velocity * lift),
					voice: "bass",
				});
			}
		}
	}
}

// The outer foreshadows the protagonist: a verbatim head quote mid-section
// sized by aBars, diminuted head cells everywhere else. Short motifs fit
// whole heads; long motifs fit only an incipit.
function renderOuterLead(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	protagonist: CarolMotif,
	opts: {
		archetype: CarolArchetype;
		headBeats: number;
		leadVelocity: number;
		quoteBar: number;
		quoteVelocity: number;
		rootCycle: readonly number[];
	},
): void {
	const head = motifHead(protagonist, opts.headBeats);
	const headMidis = transpose(head.offsets, tonic);
	const cell = protagonistHeadCell(protagonist);
	for (let bar = 0; bar < bars; bar += 1) {
		const time = (startBar + bar) * 4;
		if (bar === opts.quoteBar) {
			layMotif(
				events,
				headMidis,
				head.beatsPerNote,
				time,
				opts.quoteVelocity,
				lift,
			);
			continue;
		}
		const line = outerLeadLineFor(opts.archetype, cell, protagonist.mode, {
			invert: false,
		});
		layOuterRun(
			events,
			time,
			fitOuterLeadTonic(tonic, opts.rootCycle, bar, line),
			line,
			{
				archetype: opts.archetype,
				velocity: opts.leadVelocity * lift,
			},
		);
	}
}

// Reprise answers with the cell inverted, then quotes the protagonist tail
// across its final two bars so the da capo lands familiar. Short tails fit
// whole; long 23-43-note tunes fit only their cadence.
function renderReprise(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	protagonist: CarolMotif,
	opts: {
		archetype: CarolArchetype;
		leadVelocity: number;
		quoteVelocity: number;
		rootCycle: readonly number[];
		tailBeats: number;
	},
): void {
	const tail = motifTail(protagonist, opts.tailBeats);
	const tailMidis = transpose(tail.offsets, tonic);
	const cell = protagonistHeadCell(protagonist);
	for (let bar = 0; bar < bars - 2; bar += 1) {
		const line = outerLeadLineFor(opts.archetype, cell, protagonist.mode, {
			invert: true,
		});
		layOuterRun(
			events,
			(startBar + bar) * 4,
			fitOuterLeadTonic(tonic, opts.rootCycle, bar, line),
			line,
			{ archetype: opts.archetype, velocity: opts.leadVelocity * lift },
		);
	}
	layMotif(
		events,
		tailMidis,
		tail.beatsPerNote,
		(startBar + bars - 2) * 4,
		opts.quoteVelocity,
		lift,
	);
}

function layOuterRun(
	events: MusicEvent[],
	startTime: number,
	tonic: number,
	line: readonly number[],
	opts: { archetype: CarolArchetype; velocity: number },
): void {
	const steps = OUTER_STEPS[opts.archetype];
	if (line.length !== steps) {
		throw new Error(
			`Outer lead line has ${line.length} offsets for ${steps} steps`,
		);
	}
	const duration = outerStepDurationFor(opts.archetype);
	for (let step = 0; step < steps; step += 1) {
		events.push({
			duration,
			kind: "tone",
			midi: tonic + (line[step] as number),
			time: startTime + step * (4 / steps),
			velocity: clampVelocity(opts.velocity),
			voice: "lead",
		});
	}
}

// One loop for every lead quote: outer foreshadows, reprise tails, and
// middle statements all lay consecutive midis over their beat grid.
function layMotif(
	events: MusicEvent[],
	midis: readonly number[],
	beatsPerNote: readonly number[],
	startTime: number,
	velocity: number,
	lift: number,
): number {
	let time = startTime;
	for (const [index, midi] of midis.entries()) {
		const beats = beatsPerNote[index] as number;
		events.push({
			duration: Math.min(beats * 0.92, 3),
			kind: "tone",
			midi,
			time,
			velocity: clampVelocity(velocity * lift),
			voice: "lead",
		});
		time += beats;
	}
	return time;
}

function renderMiddle(
	events: MusicEvent[],
	startBar: number,
	bBars: number,
	motif: CarolMotif,
	tonics: CarolResult["tonics"],
	lifts: { bassLift: number; leadLift: number },
	random: RandomSource,
	opts: {
		archetype: CarolArchetype;
		bassVelocity: number;
		character: CarolCharacter;
		leadVelocity: number;
	},
): void {
	const start = startBar * 4;
	const end = start + bBars * 4;
	const breathStart = end - 4;
	if (opts.archetype === "cradleFrame") {
		for (let bar = 0; bar < bBars; bar += 1) {
			for (let step = 0; step < 8; step += 1) {
				events.push({
					duration: 0.4,
					kind: "tone",
					midi: tonics.middleBass + (step % 2 === 1 ? 7 : 0),
					time: start + bar * 4 + step * 0.5,
					velocity: clampVelocity(opts.bassVelocity * lifts.bassLift),
					voice: "bass",
				});
			}
		}
	} else if (random() < opts.character.calm) {
		for (let bar = 0; bar < bBars; bar += 1) {
			for (const half of [0, 2]) {
				events.push({
					duration: 1.8,
					kind: "tone",
					midi: tonics.middleBass + (half === 2 ? 7 : 0),
					time: start + bar * 4 + half,
					velocity: clampVelocity(opts.bassVelocity * lifts.bassLift),
					voice: "bass",
				});
			}
		}
	} else {
		for (let bar = 0; bar < bBars; bar += 1) {
			for (let quarter = 0; quarter < 4; quarter += 1) {
				events.push({
					duration: 0.9,
					kind: "tone",
					midi: tonics.middleBass + (quarter % 2 === 1 ? 7 : 0),
					time: start + bar * 4 + quarter,
					velocity: clampVelocity(opts.bassVelocity * lifts.bassLift),
					voice: "bass",
				});
			}
		}
	}
	const midis = transpose(motif.offsets, tonics.middleLead);
	const total = motif.beatsPerNote.reduce((sum, beats) => sum + beats, 0);
	// The first statement is always complete and consecutive, so every
	// piece carries the protagonist carol verbatim in order.
	let time = layMotif(
		events,
		midis,
		motif.beatsPerNote,
		start,
		opts.leadVelocity,
		lifts.leadLift,
	);
	while (time + total <= breathStart + 1e-9) {
		time = layMotif(
			events,
			midis,
			motif.beatsPerNote,
			time,
			opts.leadVelocity,
			lifts.leadLift,
		);
	}
	const fiorituraChance = 0.3 + 0.5 * opts.character.calm;
	if (breathStart - time >= 1 && random() < fiorituraChance) {
		layFioritura(
			events,
			time,
			tonics.middleLead,
			random() < 0.5 ? 1 : -1,
			lifts.leadLift,
		);
		events.push({
			duration: 0.15,
			kind: "tone",
			midi: diatonicUpperNeighbor(tonics.middleLead),
			time: breathStart - 0.25,
			velocity: clampVelocity(0.56 * lifts.leadLift),
			voice: "lead",
		});
	}
	if (!hasLeadAt(events, breathStart)) {
		events.push({
			duration: 3.5,
			kind: "tone",
			midi: tonics.middleLead,
			time: breathStart,
			velocity: clampVelocity(0.58 * lifts.leadLift),
			voice: "lead",
		});
	}
}

// Fioritura pass into the breath bar: five stepwise notes across 0.75 of a
// beat, ending on the tonic without crossing the next integer boundary.
function layFioritura(
	events: MusicEvent[],
	startTime: number,
	tonic: number,
	direction: 1 | -1,
	lift: number,
): void {
	for (let index = 0; index < 5; index += 1) {
		events.push({
			duration: 0.12,
			kind: "tone",
			midi: tonic + (index - 5) * direction,
			time: startTime + index * 0.15,
			velocity: clampVelocity(0.54 * lift),
			voice: "lead",
		});
	}
}

function diatonicUpperNeighbor(tonic: number): number {
	const tonicPc = ((tonic % 12) + 12) % 12;
	for (const step of [1, 2]) {
		const pc = (((tonic + step) % 12) + 12) % 12;
		if (MAJOR_SCALE_PCS.includes((pc - tonicPc + 12) % 12)) {
			return tonic + step;
		}
	}
	return tonic + 2;
}

function hasLeadAt(events: MusicEvent[], time: number): boolean {
	return events.some(
		(event) =>
			event.kind === "tone" && event.voice === "lead" && event.time === time,
	);
}

function renderTag(
	events: MusicEvent[],
	startBar: number,
	tagBars: number,
	tonics: CarolResult["tonics"],
	lifts: { bassLift: number; leadLift: number },
	character: CarolCharacter,
): void {
	const roots = tagRoots(tagBars, character);
	const bassVelocity = 0.45 + 0.08 * character.drive;
	const leadVelocity = 0.54 + 0.06 * character.grandeur;
	const lastLeadVelocity = 0.6 + 0.06 * character.grandeur;
	for (const [bar, offset] of roots.entries()) {
		const root = tonics.outerBass + offset;
		const last = bar === roots.length - 1;
		for (const half of [0, 2]) {
			events.push({
				duration: 1.8,
				kind: "tone",
				midi: root,
				time: (startBar + bar) * 4 + half,
				velocity: clampVelocity(
					(last ? bassVelocity + 0.05 : bassVelocity) * lifts.bassLift,
				),
				voice: "bass",
			});
		}
		const lead = leadForTagBar(bar, roots.length, tonics.outerLead);
		events.push({
			duration: last ? 3.8 : 3.5,
			kind: "tone",
			midi: lead,
			time: (startBar + bar) * 4,
			velocity: clampVelocity(
				(last ? lastLeadVelocity : leadVelocity) * lifts.leadLift,
			),
			voice: "lead",
		});
	}
}

// Dominant pedal into a tonic affirmation stays for driving tunes while
// calm tunes lean subdominant; the final root is always the tonic so the
// opening bass pitch class still closes the loop.
function tagRoots(tagBars: number, character: CarolCharacter): number[] {
	const dominant = character.drive > 0.5;
	if (tagBars === 2) {
		return [dominant ? 7 : 5, 0];
	}
	if (tagBars === 3) {
		return [dominant ? 7 : 5, dominant ? 7 : 5, 0];
	}
	if (character.grandeur > 0.6) {
		return [0, 5, 7, 0];
	}
	return [0, 3, 5, 0];
}

function leadForTagBar(bar: number, bars: number, outerLead: number): number {
	if (bar === bars - 1) {
		return outerLead + 12;
	}
	if (bar === bars - 2) {
		return outerLead + 11;
	}
	return outerLead;
}

// Outer churn intervals come from the protagonist's own steps: stepwise
// lullabies churn chromatically, leapy dances arpeggiate a broken chord.
function deriveChurnBase(character: CarolCharacter): readonly number[] {
	if (character.stepwiseFraction >= 0.65) {
		return [0, 1, 0, 1, 2, 1, 0, 1];
	}
	if (character.maxLeap >= 7) {
		return [0, 7, 12, 7, 4, 7, 12, 7];
	}
	return [0, 4, 7, 4, 3, 4, 7, 4];
}

// Root motion favors dominant drive when drive is high and the
// i-VI-iv-v nostalgia when calm is high; the opening root stays on the
// tonic so the loop still closes.
function deriveRootCycle(character: CarolCharacter): readonly number[] {
	if (character.drive > 0.6) {
		return [0, 7, 5, 7];
	}
	if (character.calm > 0.6) {
		return [0, 8, 5, 7];
	}
	return [0, 5, 3, 7];
}

function deriveOuterVelocities(character: CarolCharacter): {
	bass: number;
	downbeat: number;
	lead: number;
	quote: number;
} {
	const bass = 0.45 + 0.1 * character.drive;
	return {
		bass,
		downbeat: bass + 0.05,
		lead: 0.5 + 0.1 * character.drive,
		quote: 0.55 + 0.05 * character.grandeur,
	};
}

function deriveMiddleVelocities(character: CarolCharacter): {
	bass: number;
	lead: number;
} {
	return {
		bass: 0.36 - 0.08 * character.calm,
		lead: 0.55 + 0.1 * character.calm,
	};
}

// Head cell for fragmentation: the first notes fitting about one bar,
// capped at four; long tunes fall back to their first three notes. Fails
// fast when the motif is empty instead of padding silence into the form.
function protagonistHeadCell(motif: CarolMotif): readonly number[] {
	const head = motifHead(motif, 4);
	if (head.offsets.length >= 2 && head.offsets.length <= 4) {
		return head.offsets;
	}
	if (motif.offsets.length >= 3) {
		return motif.offsets.slice(0, 3);
	}
	throw new Error(`Cannot fragment protagonist motif ${motif.id}`);
}

// Schumann-style answer: mirror the cell around its first note so the
// downbeat stays while every interval negates; a unison cell retrogrades.
function invertHeadCell(cell: readonly number[]): number[] {
	if (cell.length === 0) {
		throw new Error("Cannot invert an empty head cell");
	}
	const pivot = cell[0] as number;
	const inverted = cell.map((offset) => 2 * pivot - offset);
	if (inverted.every((offset, index) => offset === cell[index])) {
		return [...cell].reverse();
	}
	return inverted;
}

function scalePcsForMode(mode: CarolMode): readonly number[] {
	return mode === "minor" ? MINOR_SCALE_PCS : MAJOR_SCALE_PCS;
}

// Nearest scale step from an offset in one direction, for neighbor and
// passing tones that stay diatonic to the carol's mode.
function diatonicNeighborOffset(
	offset: number,
	direction: 1 | -1,
	mode: CarolMode,
): number {
	const scale = scalePcsForMode(mode);
	for (const step of [1, 2]) {
		const candidate = offset + step * direction;
		if (scale.includes(((candidate % 12) + 12) % 12)) {
			return candidate;
		}
	}
	return offset + direction;
}

function passingOffsetBetween(
	from: number,
	to: number,
	mode: CarolMode,
): number {
	if (from === to) {
		return diatonicNeighborOffset(from, 1, mode);
	}
	const direction: 1 | -1 = to > from ? 1 : -1;
	return diatonicNeighborOffset(from, direction, mode);
}

// Diminution of one head cell to a full bar: quarters stay whole, eighths
// split each quarter with a passing tone, sixteenths add a lower neighbor.
function outerLeadLineFor(
	archetype: CarolArchetype,
	cell: readonly number[],
	mode: CarolMode,
	opts: { invert: boolean },
): number[] {
	if (cell.length === 0) {
		throw new Error("Cannot diminute an empty head cell");
	}
	const source = opts.invert ? invertHeadCell(cell) : cell;
	const structural = [0, 1, 2, 3].map(
		(index) => source[index % source.length] as number,
	);
	if (archetype === "cradleFrame") {
		return structural;
	}
	if (archetype === "danceFrame") {
		const line: number[] = [];
		for (let index = 0; index < 4; index += 1) {
			const current = structural[index] as number;
			const next = structural[(index + 1) % 4] as number;
			line.push(current, passingOffsetBetween(current, next, mode));
		}
		return line;
	}
	const line: number[] = [];
	for (let index = 0; index < 4; index += 1) {
		const current = structural[index] as number;
		const next = structural[(index + 1) % 4] as number;
		line.push(
			current,
			diatonicNeighborOffset(current, -1, mode),
			current,
			passingOffsetBetween(current, next, mode),
		);
	}
	return line;
}

// Bar transposition follows the bass root cycle so the figuration sings
// over its own harmony, shifting one octave only to stay on the piano.
function fitOuterLeadTonic(
	tonic: number,
	rootCycle: readonly number[],
	bar: number,
	line: readonly number[],
): number {
	const barTonic = tonic + (rootCycle[bar % rootCycle.length] as number);
	if (barTonic + Math.max(...line) > 96) {
		return barTonic - 12;
	}
	if (barTonic + Math.min(...line) < 48) {
		return barTonic + 12;
	}
	return barTonic;
}

// Pitch builders for the outer rhythm scaffolding: pure offsets above the
// bar root or section tonic so later commits swap sources without touching
// loops, durations, or event shapes.
function expandChurnFull(churnBase: readonly number[]): number[] {
	const full: number[] = [];
	for (const tone of churnBase) {
		full.push(tone, 12);
	}
	return full;
}

function outerBassRootAt(
	tonic: number,
	rootCycle: readonly number[],
	bar: number,
): number {
	return tonic + (rootCycle[bar % rootCycle.length] as number);
}

const OUTER_BASS_CRADLE_INDICES: readonly number[] = [0, 2, 4, 6];

function outerBassOffsetAt(
	archetype: CarolArchetype,
	churnBase: readonly number[],
	churnFull: readonly number[],
	step: number,
): number {
	if (archetype === "stormFrame") {
		return churnFull[step % churnFull.length] as number;
	}
	if (archetype === "danceFrame") {
		return churnBase[step % churnBase.length] as number;
	}
	return churnBase[OUTER_BASS_CRADLE_INDICES[step] as number] as number;
}

function outerStepDurationFor(archetype: CarolArchetype): number {
	if (archetype === "stormFrame") {
		return 0.2;
	}
	if (archetype === "danceFrame") {
		return 0.4;
	}
	return 0.9;
}

function midiForPc(pc: number, low: number): number {
	const midi = low + ((((pc - low) % 12) + 12) % 12);
	return midi;
}
