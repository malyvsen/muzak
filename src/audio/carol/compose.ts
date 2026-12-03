import { clampVelocity, subtleLift } from "../balance";
import {
	type Composition,
	type MusicEvent,
	orderEventsByTime,
} from "../compositions";
import { createRandomSource, intBetween, pickFrom, randomSeed } from "../rng";
import {
	CAROL_A_BARS_MAX,
	CAROL_A_BARS_MIN,
	CAROL_B_BARS,
	CAROL_KEYS,
	CAROL_TAG_BARS_MAX,
	CAROL_TAG_BARS_MIN,
	CAROL_TEMPO_MAX,
	CAROL_TEMPO_MIN,
	CAROLS,
	type CarolId,
	type CarolKey,
	type CarolMotif,
	type CarolSelection,
	OJ_MALUSKI_SHARP_VARIANT,
	pickCarols,
	transpose,
} from "./theory";

export interface CarolSections {
	aBars: number;
	aPrimeBars: number;
	bBars: number;
	tagBars: number;
}

export interface CarolTonics {
	stormBass: number;
	stormLead: number;
	trioBass: number;
	trioLead: number;
}

export interface CarolResult extends Composition {
	key: CarolKey;
	sections: CarolSections;
	seed: number;
	selection: CarolSelection;
	tonics: CarolTonics;
}

// Storm churn sits near velocity 0.5; the Trio drops the bass to a rocking
// 0.32 while the cantabile sings at 0.6. Contrast comes from density at one
// fixed tempo, since the engine carries a single BPM per piece.
const STORM_BASS_VELOCITY = 0.5;
const STORM_BASS_DOWNBEAT_VELOCITY = 0.55;
const STORM_LEAD_VELOCITY = 0.55;
const TRIO_BASS_VELOCITY = 0.32;
const TRIO_LEAD_VELOCITY = 0.6;
const QUOTE_LEAD_VELOCITY = 0.58;

// Natural-minor storm roots cycling i - VI - iv - v under the churn.
const STORM_ROOT_CYCLE = [0, 8, 5, 7];

// Natural-minor scale run an octave above the storm tonic, up then down.
const STORM_RUN_UP = [12, 10, 8, 7, 5, 3, 2, 0];
const STORM_RUN_DOWN = [12, 10, 8, 7, 5, 7, 8, 10];

const MAJOR_SCALE_PCS = [0, 2, 4, 5, 7, 9, 11];

export function composeCarol(seed: number = randomSeed()): CarolResult {
	const random = createRandomSource(seed);
	const key = pickFrom(random, CAROL_KEYS);
	const selection = pickCarols(random, seed);
	const tempo = intBetween(random, CAROL_TEMPO_MIN, CAROL_TEMPO_MAX);
	const aBars = intBetween(random, CAROL_A_BARS_MIN, CAROL_A_BARS_MAX);
	const bBars = CAROL_B_BARS;
	const tagBars = intBetween(random, CAROL_TAG_BARS_MIN, CAROL_TAG_BARS_MAX);
	const bassLift = subtleLift(random);
	const leadLift = subtleLift(random);
	const tonics: CarolTonics = {
		stormBass: midiForPc(key.stormMinorPc, 33),
		stormLead: midiForPc(key.stormMinorPc, 60),
		trioBass: midiForPc(key.relativeMajorPc, 41),
		trioLead: midiForPc(key.relativeMajorPc, 62),
	};
	const sections: CarolSections = {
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
	const outerMotif = CAROLS[selection.outer];
	renderStormBass(events, 0, aBars, tonics.stormBass, bassLift);
	renderStormLead(
		events,
		0,
		aBars,
		tonics.stormLead,
		leadLift,
		false,
		outerMotif,
		Math.floor(aBars / 2),
	);
	renderTrio(
		events,
		bStart,
		CAROLS[selection.trio],
		tonics,
		{ bassLift, leadLift },
		random,
	);
	renderStormBass(events, aPrimeStart, aBars, tonics.stormBass, bassLift);
	const tailMotif =
		selection.podhale === null
			? CAROLS[selection.trio]
			: podhaleMotif(selection.podhale, seed % 4 === 0);
	renderStormLeadTail(
		events,
		aPrimeStart,
		aBars,
		tonics.stormLead,
		leadLift,
		tailMotif,
	);
	renderTag(events, tagStart, tagBars, tonics, { bassLift, leadLift });
	return {
		beats: totalBars * 4,
		events: orderEventsByTime(events),
		key,
		sections,
		seed,
		selection,
		tonics,
		tempo,
	};
}

function podhaleMotif(id: CarolId, sharp: boolean): CarolMotif {
	const motif = CAROLS[id];
	if (motif.id === "ojMaluski" && sharp) {
		return { ...motif, offsets: OJ_MALUSKI_SHARP_VARIANT };
	}
	return motif;
}

function renderStormBass(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
): void {
	for (let bar = 0; bar < bars; bar += 1) {
		const root =
			tonic + (STORM_ROOT_CYCLE[bar % STORM_ROOT_CYCLE.length] as number);
		for (let step = 0; step < 16; step += 1) {
			const downbeat = step === 0;
			events.push({
				duration: downbeat ? 0.3 : 0.22,
				kind: "tone",
				midi: root + churnOffset(step),
				time: (startBar + bar) * 4 + step * 0.25,
				velocity: clampVelocity(
					(downbeat ? STORM_BASS_DOWNBEAT_VELOCITY : STORM_BASS_VELOCITY) *
						lift,
				),
				voice: "bass",
			});
		}
	}
}

// Low octave hammer on the downbeat, then octave-up broken-chord churn:
// the second sixteenth already jumps an octave, so the mono line hammers
// the octave without ever doubling a start time.
function churnOffset(step: number): number {
	const pattern = [0, 12, 7, 12, 3, 12, 7, 12, 0, 12, 7, 12, 10, 12, 7, 12];
	return pattern[step % pattern.length] as number;
}

function renderStormLead(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	invert: boolean,
	quote: CarolMotif,
	quoteBar: number,
	quoteBeats = 4,
): void {
	for (let bar = 0; bar < bars; bar += 1) {
		if (bar === quoteBar) {
			layMotifHead(
				events,
				quote,
				tonic,
				(startBar + bar) * 4,
				quoteBeats,
				lift,
			);
			continue;
		}
		const run =
			(bar + (invert ? 1 : 0)) % 2 === 0 ? STORM_RUN_UP : STORM_RUN_DOWN;
		for (let step = 0; step < 16; step += 1) {
			events.push({
				duration: 0.2,
				kind: "tone",
				midi: tonic + (run[step % run.length] as number),
				time: (startBar + bar) * 4 + step * 0.25,
				velocity: clampVelocity(STORM_LEAD_VELOCITY * lift),
				voice: "lead",
			});
		}
	}
}

// Reprise keeps the storm figuration inverted for variety, then quotes
// the carol tail across its final two bars over the continuing churn.
function renderStormLeadTail(
	events: MusicEvent[],
	startBar: number,
	bars: number,
	tonic: number,
	lift: number,
	quote: CarolMotif,
): void {
	for (let bar = 0; bar < bars - 2; bar += 1) {
		const run = bar % 2 === 0 ? STORM_RUN_DOWN : STORM_RUN_UP;
		for (let step = 0; step < 16; step += 1) {
			events.push({
				duration: 0.2,
				kind: "tone",
				midi: tonic + (run[step % run.length] as number),
				time: (startBar + bar) * 4 + step * 0.25,
				velocity: clampVelocity(STORM_LEAD_VELOCITY * lift),
				voice: "lead",
			});
		}
	}
	layMotifTail(events, quote, tonic, (startBar + bars - 2) * 4, lift);
}

// Tail quote: the last notes of a carol fitting inside two bars, so the
// reprise lands on a familiar cadence before the tag affirms the tonic.
function layMotifTail(
	events: MusicEvent[],
	motif: CarolMotif,
	tonic: number,
	startTime: number,
	lift: number,
): void {
	let beats = 0;
	let first = motif.offsets.length;
	for (let index = motif.offsets.length - 1; index >= 0; index -= 1) {
		const noteBeats = motif.beatsPerNote[index] as number;
		if (beats + noteBeats > 8 + 1e-9) {
			break;
		}
		beats += noteBeats;
		first = index;
	}
	let time = startTime;
	for (let index = first; index < motif.offsets.length; index += 1) {
		const noteBeats = motif.beatsPerNote[index] as number;
		events.push({
			duration: Math.min(noteBeats * 0.92, 3),
			kind: "tone",
			midi: tonic + (motif.offsets[index] as number),
			time,
			velocity: clampVelocity(QUOTE_LEAD_VELOCITY * lift),
			voice: "lead",
		});
		time += noteBeats;
	}
}

// Foreshadow head: the first notes of a carol fitting inside quoteBeats,
// so the storm bars name the tune without stating it in full.
function layMotifHead(
	events: MusicEvent[],
	motif: CarolMotif,
	tonic: number,
	startTime: number,
	quoteBeats: number,
	lift: number,
): void {
	let time = startTime;
	for (const [index, offset] of motif.offsets.entries()) {
		const beats = motif.beatsPerNote[index] as number;
		if (time + beats - startTime > quoteBeats + 1e-9) {
			break;
		}
		events.push({
			duration: Math.min(beats * 0.92, 3),
			kind: "tone",
			midi: tonic + offset,
			time,
			velocity: clampVelocity(QUOTE_LEAD_VELOCITY * lift),
			voice: "lead",
		});
		time += beats;
	}
}

function renderTrio(
	events: MusicEvent[],
	startBar: number,
	motif: CarolMotif,
	tonics: CarolTonics,
	lifts: { bassLift: number; leadLift: number },
	random: () => number,
): void {
	const start = startBar * 4;
	const end = start + CAROL_B_BARS * 4;
	const breathStart = end - 4;
	for (let bar = 0; bar < CAROL_B_BARS; bar += 1) {
		for (let quarter = 0; quarter < 4; quarter += 1) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: tonics.trioBass + (quarter % 2 === 1 ? 7 : 0),
				time: start + bar * 4 + quarter,
				velocity: clampVelocity(TRIO_BASS_VELOCITY * lifts.bassLift),
				voice: "bass",
			});
		}
	}
	const midis = transpose(motif.offsets, tonics.trioLead);
	const total = motif.beatsPerNote.reduce((sum, beats) => sum + beats, 0);
	// The first statement is always complete and consecutive, so every
	// piece carries the Trio carol verbatim in order.
	let time = laySequence(
		events,
		midis,
		motif.beatsPerNote,
		start,
		lifts.leadLift,
	);
	while (time + total <= breathStart + 1e-9) {
		time = laySequence(events, midis, motif.beatsPerNote, time, lifts.leadLift);
	}
	if (breathStart - time >= 1) {
		layFioritura(
			events,
			time,
			tonics.trioLead,
			random() < 0.5 ? 1 : -1,
			lifts.leadLift,
		);
		events.push({
			duration: 0.15,
			kind: "tone",
			midi: diatonicUpperNeighbor(tonics.trioLead, tonics.trioLead),
			time: breathStart - 0.25,
			velocity: clampVelocity(0.56 * lifts.leadLift),
			voice: "lead",
		});
	}
	if (!hasLeadAt(events, breathStart)) {
		events.push({
			duration: 3.5,
			kind: "tone",
			midi: tonics.trioLead,
			time: breathStart,
			velocity: clampVelocity(0.58 * lifts.leadLift),
			voice: "lead",
		});
	}
}

function laySequence(
	events: MusicEvent[],
	midis: readonly number[],
	beatsPerNote: readonly number[],
	startTime: number,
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
			velocity: clampVelocity(TRIO_LEAD_VELOCITY * lift),
			voice: "lead",
		});
		time += beats;
	}
	return time;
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

function diatonicUpperNeighbor(tonicRef: number, midi: number): number {
	const tonicPc = ((tonicRef % 12) + 12) % 12;
	for (const step of [1, 2]) {
		const pc = (((midi + step) % 12) + 12) % 12;
		if (MAJOR_SCALE_PCS.includes((pc - tonicPc + 12) % 12)) {
			return midi + step;
		}
	}
	return midi + 2;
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
	tonics: CarolTonics,
	lifts: { bassLift: number; leadLift: number },
): void {
	const roots = tagRoots(tagBars);
	for (const [bar, offset] of roots.entries()) {
		const root = tonics.stormBass + offset;
		const last = bar === roots.length - 1;
		for (const half of [0, 2]) {
			events.push({
				duration: 1.8,
				kind: "tone",
				midi: root,
				time: (startBar + bar) * 4 + half,
				velocity: clampVelocity(
					(last ? 0.55 : STORM_BASS_VELOCITY) * lifts.bassLift,
				),
				voice: "bass",
			});
		}
		const lead = leadForTagBar(bar, roots.length, tonics.stormLead);
		events.push({
			duration: last ? 3.8 : 3.5,
			kind: "tone",
			midi: lead,
			time: (startBar + bar) * 4,
			velocity: clampVelocity((last ? 0.64 : 0.56) * lifts.leadLift),
			voice: "lead",
		});
	}
}

// Dominant pedal into a tonic affirmation: the final lead tonic shares its
// pitch class with the opening storm bass, closing the loop.
function tagRoots(tagBars: number): number[] {
	if (tagBars === 2) {
		return [7, 0];
	}
	if (tagBars === 3) {
		return [7, 7, 0];
	}
	return [0, 5, 7, 0];
}

function leadForTagBar(bar: number, bars: number, stormLead: number): number {
	if (bar === bars - 1) {
		return stormLead + 12;
	}
	if (bar === bars - 2) {
		return stormLead + 11;
	}
	return stormLead;
}

function midiForPc(pc: number, low: number): number {
	const midi = low + ((((pc - low) % 12) + 12) % 12);
	return midi;
}
