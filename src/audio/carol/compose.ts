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
	type CarolMotif,
	type CarolSelection,
	headBeatsFor,
	motifHead,
	motifTail,
	pickCarols,
	resolveMotif,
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
	const sharpPodhale = random() < 0.5;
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
	const contrastMotif = CAROLS[selection.contrast] as CarolMotif;
	const tailMotif = resolveMotif(selection.repriseTail, sharpPodhale);
	const churnBase = deriveChurnBase(character);
	const runs = deriveRuns(character);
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
	renderOuterLead(events, 0, aBars, tonics.outerLead, leadLift, contrastMotif, {
		archetype,
		headBeats,
		leadVelocity: outerVel.lead,
		quoteBar: Math.floor(aBars / 2),
		quoteVelocity: outerVel.quote,
		runs,
	});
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
		tailMotif,
		{
			archetype,
			leadVelocity: outerVel.lead,
			quoteVelocity: outerVel.quote,
			runs,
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

// The outer names the contrast tune without stating it: a short head quote
// mid-section sized by aBars, scale runs everywhere else. Short motifs fit
// whole heads; long motifs fit only an incipit.
function renderOuterLead(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	quote: CarolMotif,
	opts: {
		archetype: CarolArchetype;
		headBeats: number;
		leadVelocity: number;
		quoteBar: number;
		quoteVelocity: number;
		runs: { descent: readonly number[]; rebound: readonly number[] };
	},
): void {
	const head = motifHead(quote, opts.headBeats);
	const headMidis = transpose(head.offsets, tonic);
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
		layOuterRun(
			events,
			time,
			tonic,
			bar % 2 === 0 ? opts.runs.descent : opts.runs.rebound,
			{
				archetype: opts.archetype,
				velocity: opts.leadVelocity * lift,
			},
		);
	}
}

// Reprise keeps the outer figuration in opposite phase, then quotes the
// tail across its final two bars so the close lands familiar. Short tails
// fit whole; long 23-43-note tunes fit only their cadence.
function renderReprise(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	quote: CarolMotif,
	opts: {
		archetype: CarolArchetype;
		leadVelocity: number;
		quoteVelocity: number;
		runs: { descent: readonly number[]; rebound: readonly number[] };
		tailBeats: number;
	},
): void {
	const tail = motifTail(quote, opts.tailBeats);
	const tailMidis = transpose(tail.offsets, tonic);
	for (let bar = 0; bar < bars - 2; bar += 1) {
		layOuterRun(
			events,
			(startBar + bar) * 4,
			tonic,
			bar % 2 === 0 ? opts.runs.rebound : opts.runs.descent,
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
	run: readonly number[],
	opts: { archetype: CarolArchetype; velocity: number },
): void {
	const steps = OUTER_STEPS[opts.archetype];
	const duration = outerStepDurationFor(opts.archetype);
	for (let step = 0; step < steps; step += 1) {
		const offset = outerRunOffsetAt(opts.archetype, run, step);
		events.push({
			duration,
			kind: "tone",
			midi: tonic + offset,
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

// Run contours sample their stride from meanStep so stepwise tunes run by
// seconds and leapy tunes by thirds/fourths, staying inside the octave.
function deriveRuns(character: CarolCharacter): {
	descent: readonly number[];
	rebound: readonly number[];
} {
	const stride = Math.min(4, Math.max(1, Math.round(character.meanStep)));
	const descent: number[] = [];
	for (let index = 0; index < 8; index += 1) {
		descent.push(Math.max(0, 12 - index * stride));
	}
	const rebound: number[] = [];
	for (let index = 0; index < 4; index += 1) {
		rebound.push(Math.max(0, 12 - index * stride));
	}
	const pivot = rebound[3] as number;
	for (let index = 1; index <= 4; index += 1) {
		rebound.push(Math.min(12, pivot + index * stride));
	}
	return { descent, rebound };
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

function outerRunOffsetAt(
	archetype: CarolArchetype,
	run: readonly number[],
	step: number,
): number {
	if (archetype === "cradleFrame") {
		return run[(step * 2) % run.length] as number;
	}
	return run[step % run.length] as number;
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
