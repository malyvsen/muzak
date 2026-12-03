import { clampVelocity, nextSubtleLift } from "../balance";
import type { Composition, MusicEvent, TempoPoint } from "../compositions";
import {
	createRng,
	nextFloat,
	nextInt,
	pick,
	type Rng,
	randomSeed,
} from "../rng";
import { SAMPLE_RANGES } from "../samples";
import {
	clampViolin,
	diatonicTriadForTonic,
	majorScaleForTonic,
	pickTempo,
	SONATINA_KEYS,
	type TriadQuality,
	tonicPitchClass,
	triadVoicing,
} from "./theory";

// Exposition is fixed: 8 primary + 4 transition + 8 secondary + 2 codetta.
export const SONATINA_EXPOSITION_BARS = 22;

const PRIMARY_BARS = 8;
const TRANSITION_BARS = 4;
const SECONDARY_BARS = 8;
const RECAP_BARS = PRIMARY_BARS + TRANSITION_BARS + SECONDARY_BARS;
const DEVELOPMENT_CHOICES = [8, 10, 12] as const;
const CODA_CHOICES = [4, 5, 6] as const;

const VIOLIN_LOW = SAMPLE_RANGES.violin.low;
const VIOLIN_HIGH = SAMPLE_RANGES.violin.high;
const PIANO_ROOT_LOW = 60;
const PIANO_ROOT_HIGH = 72;

const VIOLIN_BASE_VELOCITY = 0.56;
const VIOLIN_SWELL_GAIN = 0.08;
const VIOLIN_DOWNBEAT_BONUS = 0.02;
const VIOLIN_ARRIVAL_VELOCITY = 0.68;
const VIOLIN_HOLD_VELOCITY = 0.56;
const VIOLIN_QUARTER_DURATION = 0.95;
const VIOLIN_ARRIVAL_DURATION = 1.8;
const VIOLIN_HOLD_DURATION = 3.8;

const PIANO_BASE_VELOCITY = 0.47;
const PIANO_SWELL_GAIN = 0.06;
const PIANO_DOWNBEAT_BONUS = 0.04;
const PIANO_DURATION = 0.34;

// Whole-piece dynamics arch: small enough to keep the 0.5–0.8 lead,
// 0.35–0.65 bass, and bass-under-lead bounds passing.
const EXPOSITION_GAIN = 1;
const DEVELOPMENT_PEAK_GAIN = 1.06;
const RECAP_START_GAIN = 1.04;
const RECAP_END_GAIN = 1;
const CODA_START_GAIN = 0.99;
const CODA_END_GAIN = 0.97;
const HOLD_GAIN = 0.95;

// Articulation by section: development detaches non-arrivals, coda body
// broadens them; arrivals keep their rhetoric except for a slight coda
// broadening capped to preserve the arrival ordering tests.
const DEVELOPMENT_QUARTER_DURATION = 0.9;
const CODA_QUARTER_DURATION = 1.08;
const CODA_ARRIVAL_DURATION = 2;

// Eighth-note Alberti patterns, alternating per bar for variety.
const ALBERTI_A = [0, 2, 1, 2, 0, 2, 1, 2];
const ALBERTI_B = [0, 1, 2, 1, 0, 1, 2, 1];

interface ChordSpec {
	degree: number;
	forceInversion?: 0 | 1 | 2;
	qualityOverride?: TriadQuality;
	tonicPc: number;
}

type SonatinaSection =
	| "exposition"
	| "development"
	| "recap"
	| "coda"
	| "final";

interface BarPlan {
	chord: ChordSpec;
	kind: "cadence" | "hold" | "rest" | "walk";
	motive: boolean;
	scale: readonly number[];
	section: SonatinaSection;
	// Phrase swell 0–1: 1 on cadence arrivals, 0 at phrase starts.
	swell: number;
	// Section gain over the phrase swell: exposition around 1, development
	// crescendo to the retransition, recap easing from slightly above,
	// coda body diminuendo to the quiet hold.
	sectionGain: number;
}

// Downbeat-accented violin with a swell toward the cadence arrival.
function violinVelocity(swell: number, slot: number): number {
	return (
		VIOLIN_BASE_VELOCITY +
		VIOLIN_SWELL_GAIN * swell +
		(slot === 0 ? VIOLIN_DOWNBEAT_BONUS : 0)
	);
}

// Detached Alberti under the lead: always below the softest violin.
function pianoVelocity(swell: number, slot: number): number {
	return (
		PIANO_BASE_VELOCITY +
		PIANO_SWELL_GAIN * swell +
		(slot === 0 ? PIANO_DOWNBEAT_BONUS : 0)
	);
}

// Linear blend between arch anchors across a section.
function mix(from: number, to: number, ratio: number): number {
	return from + (to - from) * ratio;
}

function quarterDurationFor(section: SonatinaSection): number {
	if (section === "development") {
		return DEVELOPMENT_QUARTER_DURATION;
	}
	if (section === "coda") {
		return CODA_QUARTER_DURATION;
	}
	return VIOLIN_QUARTER_DURATION;
}

function arrivalDurationFor(section: SonatinaSection): number {
	return section === "coda" ? CODA_ARRIVAL_DURATION : VIOLIN_ARRIVAL_DURATION;
}

export function composeSonatina(seed: number = randomSeed()): Composition {
	let rng = createRng(seed);
	const tempoStep = pickTempo(rng);
	rng = tempoStep.rng;
	const tempo = tempoStep.value;
	const keyStep = pick(rng, SONATINA_KEYS);
	rng = keyStep.rng;
	const key = keyStep.value;
	const tonicPc = tonicPitchClass(key);
	const dominantPc = (tonicPc + 7) % 12;
	const motiveDeltas: number[] = [];
	for (let index = 0; index < 3; index += 1) {
		const size = nextInt(rng, 1, 5);
		const sign = nextFloat(size.rng);
		motiveDeltas.push(sign.value < 0.5 ? -size.value : size.value);
		rng = sign.rng;
	}
	const developmentStep = pick(rng, DEVELOPMENT_CHOICES);
	rng = developmentStep.rng;
	const codaStep = pick(rng, CODA_CHOICES);
	rng = codaStep.rng;
	const developmentBars = developmentStep.value;
	const codaBars = codaStep.value;

	const violinLiftStep = nextSubtleLift(rng);
	const violinLift = violinLiftStep.value;
	const pianoLiftStep = nextSubtleLift(violinLiftStep.rng);
	const pianoLift = pianoLiftStep.value;
	rng = pianoLiftStep.rng;

	const plans = buildForm(tonicPc, dominantPc, developmentBars, codaBars);
	const events: MusicEvent[] = [];
	let violinMidi = nearestChordTone(77, [tonicPc]);
	let pianoLow = 64;
	for (const [index, plan] of plans.entries()) {
		if (plan.kind === "rest") {
			continue;
		}
		// Section arch over the phrase swell, with per-piece lifts.
		const lead = (base: number): number =>
			clampVelocity(base * violinLift * plan.sectionGain);
		const bass = (base: number): number =>
			clampVelocity(base * pianoLift * plan.sectionGain);
		if (plan.kind === "hold") {
			const hold = nearestChordTone(violinMidi, [tonicPc]);
			events.push({
				duration: VIOLIN_HOLD_DURATION,
				kind: "tone",
				midi: hold,
				time: index * 4,
				velocity: lead(VIOLIN_HOLD_VELOCITY),
				voice: "lead",
			});
			violinMidi = hold;
			continue;
		}
		const chord = resolveChord(plan.chord, pianoLow);
		pianoLow = chord.voicing[0] as number;
		const toneSet = [...new Set([...plan.scale, ...chord.tones])];
		const quarterDuration = quarterDurationFor(plan.section);
		const arrivalDuration = arrivalDurationFor(plan.section);
		if (plan.motive) {
			const start = nearestChordTone(violinMidi, chord.tones);
			const line = playMotive(start, motiveDeltas, toneSet);
			for (const [slot, midi] of line.entries()) {
				events.push({
					duration: quarterDuration,
					kind: "tone",
					midi,
					time: index * 4 + slot,
					velocity: lead(violinVelocity(plan.swell, slot)),
					voice: "lead",
				});
			}
			violinMidi = line[line.length - 1] as number;
		} else if (plan.kind === "walk") {
			for (let slot = 0; slot < 4; slot += 1) {
				const step = walkNote(rng, violinMidi, toneSet);
				rng = step.rng;
				violinMidi = step.midi;
				events.push({
					duration: quarterDuration,
					kind: "tone",
					midi: violinMidi,
					time: index * 4 + slot,
					velocity: lead(violinVelocity(plan.swell, slot)),
					voice: "lead",
				});
			}
		} else {
			for (let slot = 0; slot < 2; slot += 1) {
				const step = walkNote(rng, violinMidi, toneSet);
				rng = step.rng;
				violinMidi = step.midi;
				events.push({
					duration: quarterDuration,
					kind: "tone",
					midi: violinMidi,
					time: index * 4 + slot,
					velocity: lead(violinVelocity(plan.swell, slot)),
					voice: "lead",
				});
			}
			const arrival = nearestChordTone(violinMidi, chord.tones);
			violinMidi = arrival;
			events.push({
				duration: arrivalDuration,
				kind: "tone",
				midi: arrival,
				time: index * 4 + 2,
				velocity: lead(VIOLIN_ARRIVAL_VELOCITY),
				voice: "lead",
			});
		}
		// Consume the pattern roll even for the thinned coda so the RNG
		// stream — and every later pitch — stays exactly where it was.
		const patternPick = nextFloat(rng);
		rng = patternPick.rng;
		if (plan.section === "coda") {
			// Thinned coda body: downbeat plus beat-3 root touches, keeping
			// the beat-3 slot index so only the downbeat keeps its bonus.
			for (const [timeOffset, slot] of [
				[0, 0],
				[2, 4],
			] as const) {
				events.push({
					duration: PIANO_DURATION,
					kind: "tone",
					midi: chord.voicing[0] as number,
					time: index * 4 + timeOffset,
					velocity: bass(pianoVelocity(plan.swell, slot)),
					voice: "bass",
				});
			}
		} else {
			const pattern = patternPick.value < 0.5 ? ALBERTI_A : ALBERTI_B;
			for (const [slot, voice] of pattern.entries()) {
				events.push({
					duration: PIANO_DURATION,
					kind: "tone",
					midi: chord.voicing[voice] as number,
					time: index * 4 + slot * 0.5,
					velocity: bass(pianoVelocity(plan.swell, slot)),
					voice: "bass",
				});
			}
		}
	}
	const beats = plans.length * 4;
	const tempoMap = sonatinaTempoMap(seed, tempo, developmentBars, codaBars);
	return { beats, events, tempo, tempoMap };
}

// Tempo arch forked from the seed so note pitches and rhythms stay stable:
// exposition nominal, development lifted, recap and coda nominal, final
// hold beaten at a seeded 0.72–0.82x with a 70 BPM floor.
function sonatinaTempoMap(
	seed: number,
	tempo: number,
	developmentBars: number,
	codaBars: number,
): TempoPoint[] {
	const totalBars =
		SONATINA_EXPOSITION_BARS + developmentBars + RECAP_BARS + codaBars;
	const fork = createRng((seed ^ 0x9e3779b9) >>> 0);
	const pushStep = nextFloat(fork);
	const push = pushStep.value * 0.04;
	const rallStep = nextFloat(pushStep.rng);
	const ratio = 0.72 + rallStep.value * 0.1;
	return [
		{ beat: 0, tempo },
		{ beat: SONATINA_EXPOSITION_BARS * 4, tempo: tempo * (1 + push) },
		{ beat: (SONATINA_EXPOSITION_BARS + developmentBars) * 4, tempo },
		{ beat: (totalBars - codaBars) * 4, tempo },
		{
			beat: (totalBars - 2) * 4,
			tempo: Math.max(70, tempo * ratio),
		},
	];
}

function buildForm(
	tonicPc: number,
	dominantPc: number,
	developmentBars: number,
	codaBars: number,
): BarPlan[] {
	const tonicScale = majorScaleForTonic(tonicPc);
	const dominantScale = majorScaleForTonic(dominantPc);
	const plans: BarPlan[] = [];
	const expo: ChordSpec[] = [
		{ degree: 1, forceInversion: 0, tonicPc },
		{ degree: 5, tonicPc },
		{ degree: 1, tonicPc },
		{ degree: 5, forceInversion: 0, tonicPc },
		{ degree: 1, tonicPc },
		{ degree: 2, tonicPc },
		{ degree: 5, tonicPc },
		{ degree: 1, forceInversion: 0, tonicPc },
		{ degree: 1, tonicPc },
		{ degree: 2, qualityOverride: "major", tonicPc },
		{ degree: 2, qualityOverride: "major", tonicPc },
		{ degree: 5, forceInversion: 0, tonicPc },
		...degrees(dominantPc, [1, 6, 2, 5]),
		...degrees(dominantPc, [1, 4, 5, 1]),
		{ degree: 5, tonicPc: dominantPc },
		{ degree: 1, forceInversion: 0, tonicPc: dominantPc },
	];
	const expoKinds: ("cadence" | "walk")[] = [
		"walk",
		"walk",
		"walk",
		"cadence",
		"walk",
		"walk",
		"walk",
		"cadence",
		"walk",
		"walk",
		"walk",
		"cadence",
		"walk",
		"walk",
		"walk",
		"cadence",
		"walk",
		"walk",
		"walk",
		"cadence",
		"walk",
		"cadence",
	];
	const expoMotive = new Set([0, 4, 8, 12, 16, 20]);
	for (const [index, chord] of expo.entries()) {
		plans.push({
			chord,
			kind: expoKinds[index] as "cadence" | "walk",
			motive: expoMotive.has(index),
			scale:
				index < PRIMARY_BARS + TRANSITION_BARS ? tonicScale : dominantScale,
			section: "exposition",
			sectionGain: EXPOSITION_GAIN,
			swell:
				index < SONATINA_EXPOSITION_BARS - 2 ? (index % 4) / 3 : index - 20,
		});
	}
	const fragmentCount = (developmentBars - 2) / 2;
	const areaDegrees = [6, 3, 4, 2, 6];
	// Crescendo across the development toward the retransition peak. The
	// bar index falls out of the plan length since the exposition is fixed.
	const developmentGain = (): number =>
		mix(
			EXPOSITION_GAIN,
			DEVELOPMENT_PEAK_GAIN,
			(plans.length - SONATINA_EXPOSITION_BARS) / (developmentBars - 1),
		);
	for (let fragment = 0; fragment < fragmentCount; fragment += 1) {
		const areaDegree = areaDegrees[fragment] as number;
		const areaTonic = majorScaleForTonic(tonicPc)[areaDegree - 1] as number;
		const areaQuality = diatonicTriadForTonic(tonicPc, areaDegree).quality;
		const areaScale =
			areaQuality === "major"
				? majorScaleForTonic(areaTonic)
				: majorScaleForTonic((areaTonic + 3) % 12);
		plans.push({
			chord: { degree: 1, qualityOverride: areaQuality, tonicPc: areaTonic },
			kind: "walk",
			motive: true,
			scale: areaScale,
			section: "development",
			sectionGain: developmentGain(),
			swell: 0,
		});
		plans.push({
			chord: {
				degree: 5,
				forceInversion: 0,
				qualityOverride: "major",
				tonicPc: areaTonic,
			},
			kind: "cadence",
			motive: false,
			scale: areaScale,
			section: "development",
			sectionGain: developmentGain(),
			swell: 1,
		});
	}
	plans.push({
		chord: { degree: 1, forceInversion: 2, tonicPc },
		kind: "walk",
		motive: false,
		scale: tonicScale,
		section: "development",
		sectionGain: developmentGain(),
		swell: 0,
	});
	plans.push({
		chord: { degree: 5, forceInversion: 0, tonicPc },
		kind: "cadence",
		motive: false,
		scale: tonicScale,
		section: "development",
		sectionGain: developmentGain(),
		swell: 1,
	});
	const recap: ChordSpec[] = [
		...degrees(tonicPc, [1, 5, 1, 5]),
		...degrees(tonicPc, [1, 2, 5, 1]),
		...degrees(tonicPc, [1, 6, 2, 5]),
		...degrees(tonicPc, [1, 6, 2, 5, 1, 4, 5, 1]),
	];
	const recapMotive = new Set([0, 4, 8, 12, 16]);
	for (const [index, chord] of recap.entries()) {
		const inRecap = index % PRIMARY_BARS === PRIMARY_BARS - 1;
		const secondaryEnd = index === recap.length - 1;
		const transitionEnd = index === PRIMARY_BARS + TRANSITION_BARS - 1;
		plans.push({
			chord:
				secondaryEnd || transitionEnd ? { ...chord, forceInversion: 0 } : chord,
			kind: inRecap || secondaryEnd || transitionEnd ? "cadence" : "walk",
			motive: recapMotive.has(index),
			scale: tonicScale,
			section: "recap",
			sectionGain: mix(
				RECAP_START_GAIN,
				RECAP_END_GAIN,
				index / (recap.length - 1),
			),
			swell: (index % 4) / 3,
		});
	}
	const bodyDegrees = codaBody(codaBars - 2);
	for (const [index, degree] of bodyDegrees.entries()) {
		const last = index === bodyDegrees.length - 1;
		plans.push({
			chord:
				last || degree === 5
					? { degree, forceInversion: 0, tonicPc }
					: { degree, tonicPc },
			kind: last ? "cadence" : "walk",
			motive: index === 0,
			scale: tonicScale,
			section: "coda",
			sectionGain: mix(
				CODA_START_GAIN,
				CODA_END_GAIN,
				index / (bodyDegrees.length - 1),
			),
			swell: index / (bodyDegrees.length - 1),
		});
	}
	plans.push({
		chord: { degree: 1, tonicPc },
		kind: "hold",
		motive: false,
		scale: tonicScale,
		section: "final",
		sectionGain: HOLD_GAIN,
		swell: 0,
	});
	plans.push({
		chord: { degree: 1, tonicPc },
		kind: "rest",
		motive: false,
		scale: tonicScale,
		section: "final",
		sectionGain: HOLD_GAIN,
		swell: 0,
	});
	return plans;
}

// Coda body progressions by length: the final hold and rest bars complete
// the coda, so the body is two bars shorter than the coda itself.
function codaBody(bars: number): number[] {
	if (bars === 2) {
		return [5, 1];
	}
	if (bars === 3) {
		return [4, 5, 1];
	}
	if (bars === 4) {
		return [1, 4, 5, 1];
	}
	throw new Error(`Coda body must be 2–4 bars: ${bars}`);
}

function degrees(tonicPc: number, pattern: number[]): ChordSpec[] {
	return pattern.map((degree, index, all) => {
		const spec: ChordSpec = { degree, tonicPc };
		if (index === all.length - 1 && (degree === 1 || degree === 5)) {
			spec.forceInversion = 0;
		}
		return spec;
	});
}

interface ResolvedChord {
	tones: readonly number[];
	voicing: readonly [number, number, number];
}

function resolveChord(spec: ChordSpec, prevLow: number): ResolvedChord {
	const scale = majorScaleForTonic(spec.tonicPc);
	const rootPc = scale[spec.degree - 1] as number;
	const quality =
		spec.qualityOverride ??
		diatonicTriadForTonic(spec.tonicPc, spec.degree).quality;
	const tones = triadPitchClasses(rootPc, quality);
	const rootMidi = nearestRoot(prevLow, rootPc);
	if (spec.forceInversion !== undefined) {
		return {
			tones,
			voicing: triadVoicing(rootMidi, quality, spec.forceInversion),
		};
	}
	let best: readonly [number, number, number] = triadVoicing(
		rootMidi,
		quality,
		0,
	);
	for (const inversion of [0, 1, 2] as const) {
		const candidate = triadVoicing(rootMidi, quality, inversion);
		if (Math.abs(candidate[0] - prevLow) < Math.abs(best[0] - prevLow)) {
			best = candidate;
		}
	}
	return { tones, voicing: best };
}

function triadPitchClasses(
	rootPc: number,
	quality: TriadQuality,
): [number, number, number] {
	const third = (rootPc + (quality === "major" ? 4 : 3)) % 12;
	const fifth = (rootPc + (quality === "diminished" ? 6 : 7)) % 12;
	return [rootPc, third, fifth];
}

function nearestRoot(prevLow: number, rootPc: number): number {
	const base = PIANO_ROOT_LOW + ((((rootPc - PIANO_ROOT_LOW) % 12) + 12) % 12);
	let best = base;
	for (const candidate of [base - 12, base + 12]) {
		if (
			candidate >= PIANO_ROOT_LOW &&
			candidate <= PIANO_ROOT_HIGH &&
			Math.abs(candidate - prevLow) < Math.abs(best - prevLow)
		) {
			best = candidate;
		}
	}
	return best;
}

function nearestChordTone(fromMidi: number, tones: readonly number[]): number {
	let best = fromMidi;
	let bestDistance = Infinity;
	for (let midi = VIOLIN_LOW; midi <= VIOLIN_HIGH; midi += 1) {
		if (!tones.includes(midi % 12)) {
			continue;
		}
		const distance = Math.abs(midi - fromMidi);
		if (distance < bestDistance || (distance === bestDistance && midi > best)) {
			best = midi;
			bestDistance = distance;
		}
	}
	return best;
}

function playMotive(
	startMidi: number,
	deltas: readonly number[],
	toneSet: readonly number[],
): number[] {
	const line = [startMidi];
	let current = startMidi;
	for (const delta of deltas) {
		current = fitViolin(current + delta, current, delta, toneSet);
		line.push(current);
	}
	return line;
}

// Step magnitudes in semitones by roll: mostly stepwise, occasionally wider,
// always under an octave. The tritone (6) stays out for consonance.
const WALK_MAGNITUDES = [0, 1, 2, 3, 4, 5, 7] as const;
const WALK_CUTPOINTS = [0.1, 0.38, 0.63, 0.8, 0.9, 0.95] as const;

function walkNote(
	rng: Rng,
	fromMidi: number,
	toneSet: readonly number[],
): { midi: number; rng: Rng } {
	const roll = nextFloat(rng);
	let magnitude: number = WALK_MAGNITUDES[WALK_MAGNITUDES.length - 1] as number;
	for (const [index, cutpoint] of WALK_CUTPOINTS.entries()) {
		if (roll.value < cutpoint) {
			magnitude = WALK_MAGNITUDES[index] as number;
			break;
		}
	}
	if (magnitude === 0) {
		return { midi: fitViolin(fromMidi, fromMidi, 0, toneSet), rng: roll.rng };
	}
	const sign = nextFloat(roll.rng);
	const delta = sign.value < 0.5 ? -magnitude : magnitude;
	return {
		midi: fitViolin(fromMidi + delta, fromMidi, delta, toneSet),
		rng: sign.rng,
	};
}

function fitViolin(
	raw: number,
	fromMidi: number,
	delta: number,
	toneSet: readonly number[],
): number {
	const snapped = snapToToneSet(raw, toneSet);
	if (snapped >= VIOLIN_LOW && snapped <= VIOLIN_HIGH) {
		return snapped;
	}
	const mirrored = snapToToneSet(fromMidi - delta, toneSet);
	if (mirrored >= VIOLIN_LOW && mirrored <= VIOLIN_HIGH) {
		return mirrored;
	}
	return clampViolin(snapped);
}

function snapToToneSet(raw: number, toneSet: readonly number[]): number {
	const target = ((Math.round(raw) % 12) + 12) % 12;
	if (toneSet.includes(target)) {
		return Math.round(raw);
	}
	for (let distance = 1; distance <= 6; distance += 1) {
		const up = (target + distance) % 12;
		const down = (target - distance + 12) % 12;
		if (toneSet.includes(up)) {
			return Math.round(raw) + distance;
		}
		if (toneSet.includes(down)) {
			return Math.round(raw) - distance;
		}
	}
	return Math.round(raw);
}

export function sonatinaBeatsRange(): { max: number; min: number } {
	const minDev = DEVELOPMENT_CHOICES[0] as number;
	const maxDev = DEVELOPMENT_CHOICES[DEVELOPMENT_CHOICES.length - 1] as number;
	const minCoda = CODA_CHOICES[0] as number;
	const maxCoda = CODA_CHOICES[CODA_CHOICES.length - 1] as number;
	const minBars = SONATINA_EXPOSITION_BARS + minDev + RECAP_BARS + minCoda;
	const maxBars = SONATINA_EXPOSITION_BARS + maxDev + RECAP_BARS + maxCoda;
	return { max: maxBars * 4, min: minBars * 4 };
}
