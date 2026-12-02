import type { Composition, MusicEvent } from "../compositions";
import { SAMPLE_RANGES } from "../samples";
import { createRng, nextFloat, nextInt, pick, type Rng } from "./rng";
import {
	diatonicTriadForTonic,
	majorScaleForTonic,
	SONATINA_KEYS,
	type TriadQuality,
	tonicPitchClass,
	triadVoicing,
} from "./theory";

// Fixed default seed so the sonatina entry stays deterministic for
// existing callers; the engine owns a counter for endless chaining.
export const SONATINA_DEFAULT_SEED = 0;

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

const PIANO_BASE_VELOCITY = 0.36;
const PIANO_SWELL_GAIN = 0.06;
const PIANO_DOWNBEAT_BONUS = 0.04;
const PIANO_DURATION = 0.34;

interface ChordSpec {
	degree: number;
	forceInversion?: 0 | 1 | 2;
	qualityOverride?: TriadQuality;
	tonicPc: number;
}

interface BarPlan {
	chord: ChordSpec;
	kind: "cadence" | "flow" | "hold" | "silent";
	motive: boolean;
	scale: readonly number[];
	// Phrase swell 0–1: 1 on cadence arrivals, 0 at phrase starts.
	swell: number;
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

export function composeSonatina(seed: number): Composition {
	let rng = createRng(seed);
	const keyPick = pick(rng, SONATINA_KEYS);
	rng = keyPick.rng;
	const key = keyPick.value;
	const tonicPc = tonicPitchClass(key);
	const dominantPc = (tonicPc + 7) % 12;
	const motivePick = {
		deltas: [] as number[],
		rng,
	};
	for (let index = 0; index < 3; index += 1) {
		const size = nextInt(motivePick.rng, 1, 5);
		const sign = nextFloat(size.rng);
		motivePick.deltas.push(sign.value < 0.5 ? -size.value : size.value);
		motivePick.rng = sign.rng;
	}
	rng = motivePick.rng;
	const developmentPick = pick(rng, DEVELOPMENT_CHOICES);
	rng = developmentPick.rng;
	const codaPick = pick(rng, CODA_CHOICES);
	rng = codaPick.rng;
	const developmentBars = developmentPick.value;
	const codaBars = codaPick.value;

	const plans = buildForm(tonicPc, dominantPc, developmentBars, codaBars);
	const events: MusicEvent[] = [];
	let violinMidi = violinStart(tonicPc);
	let pianoLow = 64;
	for (const [index, plan] of plans.entries()) {
		if (plan.kind === "silent") {
			continue;
		}
		if (plan.kind === "hold") {
			const hold = nearestChordTone(violinMidi, [tonicPc]);
			events.push({
				duration: VIOLIN_HOLD_DURATION,
				kind: "tone",
				midi: hold,
				time: index * 4,
				velocity: VIOLIN_HOLD_VELOCITY,
				voice: "lead",
			});
			violinMidi = hold;
			continue;
		}
		const chord = resolveChord(plan.chord, pianoLow);
		pianoLow = chord.voicing[0] as number;
		const toneSet = [...new Set([...plan.scale, ...chord.tones])];
		if (plan.motive) {
			const start = nearestChordTone(violinMidi, chord.tones);
			const line = playMotive(start, motivePick.deltas, toneSet);
			for (const [slot, midi] of line.entries()) {
				events.push({
					duration: VIOLIN_QUARTER_DURATION,
					kind: "tone",
					midi,
					time: index * 4 + slot,
					velocity: violinVelocity(plan.swell, slot),
					voice: "lead",
				});
			}
			violinMidi = line[line.length - 1] as number;
		} else if (plan.kind === "flow") {
			for (let slot = 0; slot < 4; slot += 1) {
				const step = walkNote(rng, violinMidi, toneSet);
				rng = step.rng;
				violinMidi = step.midi;
				events.push({
					duration: VIOLIN_QUARTER_DURATION,
					kind: "tone",
					midi: violinMidi,
					time: index * 4 + slot,
					velocity: violinVelocity(plan.swell, slot),
					voice: "lead",
				});
			}
		} else {
			for (let slot = 0; slot < 2; slot += 1) {
				const step = walkNote(rng, violinMidi, toneSet);
				rng = step.rng;
				violinMidi = step.midi;
				events.push({
					duration: VIOLIN_QUARTER_DURATION,
					kind: "tone",
					midi: violinMidi,
					time: index * 4 + slot,
					velocity: violinVelocity(plan.swell, slot),
					voice: "lead",
				});
			}
			const arrival = nearestChordTone(violinMidi, chord.tones);
			violinMidi = arrival;
			events.push({
				duration: VIOLIN_ARRIVAL_DURATION,
				kind: "tone",
				midi: arrival,
				time: index * 4 + 2,
				velocity: VIOLIN_ARRIVAL_VELOCITY,
				voice: "lead",
			});
		}
		const patternPick = nextFloat(rng);
		rng = patternPick.rng;
		const pattern =
			patternPick.value < 0.5
				? [0, 2, 1, 2, 0, 2, 1, 2]
				: [0, 1, 2, 1, 0, 1, 2, 1];
		for (const [slot, voice] of pattern.entries()) {
			events.push({
				duration: PIANO_DURATION,
				kind: "tone",
				midi: chord.voicing[voice] as number,
				time: index * 4 + slot * 0.5,
				velocity: pianoVelocity(plan.swell, slot),
				voice: "bass",
			});
		}
	}
	return { beats: plans.length * 4, events };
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
	const expoKinds: ("cadence" | "flow")[] = [
		"flow",
		"flow",
		"flow",
		"cadence",
		"flow",
		"flow",
		"flow",
		"cadence",
		"flow",
		"flow",
		"flow",
		"cadence",
		"flow",
		"flow",
		"flow",
		"cadence",
		"flow",
		"flow",
		"flow",
		"cadence",
		"flow",
		"cadence",
	];
	const expoMotive = new Set([0, 4, 8, 12, 16, 20]);
	for (const [index, chord] of expo.entries()) {
		plans.push({
			chord,
			kind: expoKinds[index] as "cadence" | "flow",
			motive: expoMotive.has(index),
			scale:
				index < PRIMARY_BARS + TRANSITION_BARS ? tonicScale : dominantScale,
			swell:
				index < SONATINA_EXPOSITION_BARS - 2 ? (index % 4) / 3 : index - 20,
		});
	}
	const fragmentCount = (developmentBars - 2) / 2;
	const areaDegrees = [6, 3, 4, 2, 6];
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
			kind: "flow",
			motive: true,
			scale: areaScale,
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
			swell: 1,
		});
	}
	plans.push({
		chord: { degree: 1, forceInversion: 2, tonicPc },
		kind: "flow",
		motive: false,
		scale: tonicScale,
		swell: 0,
	});
	plans.push({
		chord: { degree: 5, forceInversion: 0, tonicPc },
		kind: "cadence",
		motive: false,
		scale: tonicScale,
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
			kind: inRecap || secondaryEnd || transitionEnd ? "cadence" : "flow",
			motive: recapMotive.has(index),
			scale: tonicScale,
			swell: (index % 4) / 3,
		});
	}
	const soundingCoda = codaBars - 1;
	const bodyOptions: Record<number, number[]> = {
		2: [5, 1],
		3: [4, 5, 1],
		4: [1, 4, 5, 1],
	};
	const bodyDegrees = bodyOptions[soundingCoda - 1] ?? [5, 1];
	for (const [index, degree] of bodyDegrees.entries()) {
		const last = index === bodyDegrees.length - 1;
		plans.push({
			chord:
				last || degree === 5
					? { degree, forceInversion: 0, tonicPc }
					: { degree, tonicPc },
			kind: last ? "cadence" : "flow",
			motive: index === 0,
			scale: tonicScale,
			swell: bodyDegrees.length === 1 ? 1 : index / (bodyDegrees.length - 1),
		});
	}
	plans.push({
		chord: { degree: 1, tonicPc },
		kind: "hold",
		motive: false,
		scale: tonicScale,
		swell: 0,
	});
	plans.push({
		chord: { degree: 1, tonicPc },
		kind: "silent",
		motive: false,
		scale: tonicScale,
		swell: 0,
	});
	return plans;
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
	let best = triadVoicing(rootMidi, quality, 0);
	for (const inversion of [1, 2] as const) {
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
	let best = PIANO_ROOT_LOW + ((((rootPc - PIANO_ROOT_LOW) % 12) + 12) % 12);
	if (best < PIANO_ROOT_LOW) {
		best += 12;
	}
	let candidate = best;
	while (candidate + 12 <= PIANO_ROOT_HIGH) {
		candidate += 12;
		if (Math.abs(candidate - prevLow) < Math.abs(best - prevLow)) {
			best = candidate;
		}
	}
	candidate = best;
	while (candidate - 12 >= PIANO_ROOT_LOW) {
		candidate -= 12;
		if (Math.abs(candidate - prevLow) < Math.abs(best - prevLow)) {
			best = candidate;
		}
	}
	return best;
}

function violinStart(tonicPc: number): number {
	let best = VIOLIN_LOW + ((((tonicPc - VIOLIN_LOW) % 12) + 12) % 12);
	while (best + 12 <= VIOLIN_HIGH) {
		const higher = best + 12;
		if (Math.abs(higher - 77) < Math.abs(best - 77)) {
			best = higher;
		} else {
			break;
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
		current = confine(current + delta, current, delta, toneSet);
		line.push(current);
	}
	return line;
}

function walkNote(
	rng: Rng,
	fromMidi: number,
	toneSet: readonly number[],
): { midi: number; rng: Rng } {
	const roll = nextFloat(rng);
	let delta: number;
	if (roll.value < 0.1) {
		delta = 0;
	} else if (roll.value < 0.38) {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -1 : 1;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	} else if (roll.value < 0.63) {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -2 : 2;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	} else if (roll.value < 0.8) {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -3 : 3;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	} else if (roll.value < 0.9) {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -4 : 4;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	} else if (roll.value < 0.95) {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -5 : 5;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	} else {
		const sign = nextFloat(roll.rng);
		delta = sign.value < 0.5 ? -7 : 7;
		return {
			midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
			rng: sign.rng,
		};
	}
	return {
		midi: confine(fromMidi + delta, fromMidi, delta, toneSet),
		rng: roll.rng,
	};
}

function confine(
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
	const folded = (((snapped - VIOLIN_LOW) % 12) + 12) % 12;
	return VIOLIN_LOW + folded;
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
