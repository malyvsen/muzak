import type { Composition, MusicEvent } from "../compositions";
import {
	createRng,
	nextChance,
	nextFloatBetween,
	nextInt,
	pick,
	type Rng,
	randomSeed,
} from "../rng";
import {
	type AmbientMode,
	CADENCE_CHANCE,
	HIGH_BAND,
	LEAD_BAND,
	LOW_BAND,
	MAX_PHRASES,
	MID_BAND,
	MIN_PHRASES,
	MODES,
	PALETTES,
	PHRASE_LEN_MAX,
	PHRASE_LEN_MIN,
	TEMPO_MAX,
	TEMPO_MIN,
} from "./theory";

// Each call writes a fresh piece (key, palette, tempo, form); duration
// emerges from the cadence decision plus a silent breath, never a preset.
export function composeAmbientPiece(seed: number = randomSeed()): Composition {
	let rng = createRng(seed);
	const tempoStep = nextFloatBetween(rng, TEMPO_MIN, TEMPO_MAX);
	rng = tempoStep.rng;
	const tempo = tempoStep.value;
	const tonicStep = nextInt(rng, 0, 12);
	rng = tonicStep.rng;
	const tonicPc = tonicStep.value;
	const modeStep = pick(rng, MODES);
	rng = modeStep.rng;
	const mode = modeStep.value;
	const paletteStep = pick(rng, PALETTES);
	rng = paletteStep.rng;
	const palette = paletteStep.value;
	// Per-piece balance: droplets sing over pads, consecutive pieces differ.
	const padLiftStep = nextFloatBetween(rng, 0.95, 1.05);
	rng = padLiftStep.rng;
	const padLift = padLiftStep.value;
	const leadLiftStep = nextFloatBetween(rng, 0.95, 1.05);
	rng = leadLiftStep.rng;
	const leadLift = leadLiftStep.value;
	const breathStep = nextFloatBetween(rng, 2, 8);
	rng = breathStep.rng;
	const breathBeats = Math.max(2, Math.round((breathStep.value * tempo) / 60));
	// Tonic voiced low so roots start in the cello band.
	const tonicLow = 46 + ((((tonicPc - 46) % 12) + 12) % 12);

	const phrasesStep = sketchPhrases(rng);
	rng = phrasesStep.rng;
	const phrases = phrasesStep.value;
	const events: MusicEvent[] = [];
	let cursor = 0;
	let bass = tonicLow;
	let upper: readonly number[] | null = null;
	let droplet: number | null = null;
	for (const [index, phrase] of phrases.entries()) {
		const final = index === phrases.length - 1;
		const arc = index === 0 ? 0.7 : final ? 0.55 : 1.1;
		const chord = chordPitches(tonicPc, mode, phrase.degree);
		const bassStep = nearestWithPc(bass, chord[0] as number, LOW_BAND, rng);
		rng = bassStep.rng;
		bass = bassStep.value;
		const padDuration = phrase.len + (final ? breathBeats : 1);
		const padStep = nextFloatBetween(rng, 0.12, 0.16);
		rng = padStep.rng;
		events.push({
			duration: padDuration,
			kind: "tone",
			midi: bass,
			time: cursor,
			velocity: clampVelocity(padStep.value * arc * padLift),
			voice: "pad",
		});
		if (palette === "strings") {
			if (bass + 7 <= LOW_BAND.high) {
				const fifthStep = nextFloatBetween(rng, 0.12, 0.16);
				rng = fifthStep.rng;
				events.push({
					duration: padDuration,
					kind: "tone",
					midi: bass + 7,
					time: cursor,
					velocity: clampVelocity(fifthStep.value * arc * padLift),
					voice: "pad",
				});
			}
			const upperStep = pushUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				HIGH_BAND,
				padLift,
			);
			rng = upperStep.rng;
			upper = upperStep.value;
		} else if (palette === "wash") {
			const upperStep = pushUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				MID_BAND,
				padLift,
			);
			rng = upperStep.rng;
			upper = upperStep.value;
		}
		const dropletStep = pushDroplets(
			events,
			rng,
			mode,
			cursor,
			phrase.len,
			final,
			index === 0 ? 0.22 : final ? 0.18 : 0.4,
			arc,
			droplet,
			leadLift,
		);
		rng = dropletStep.rng;
		droplet = dropletStep.value;
		cursor += phrase.len;
	}
	rng = resolveLead(events, tonicPc, rng);
	return { beats: cursor + breathBeats, events, tempo };
}

interface Phrase {
	degree: number;
	len: number;
}

function sketchPhrases(initial: Rng): { rng: Rng; value: Phrase[] } {
	let rng = initial;
	const degrees = [0];
	let degree = 0;
	while (degrees.length < MAX_PHRASES) {
		if (degrees.length >= MIN_PHRASES) {
			const cadence = nextChance(rng, CADENCE_CHANCE);
			rng = cadence.rng;
			if (cadence.value) {
				break;
			}
		}
		const step = pick(rng, [-2, -1, -1, 1, 1, 2] as const);
		rng = step.rng;
		degree = Math.min(6, Math.max(0, degree + step.value));
		degrees.push(degree);
	}
	degrees.push(0);
	const phrases: Phrase[] = [];
	for (const d of degrees) {
		const lenStep = nextInt(rng, PHRASE_LEN_MIN, PHRASE_LEN_MAX + 1);
		rng = lenStep.rng;
		phrases.push({ degree: d, len: lenStep.value });
	}
	return { rng, value: phrases };
}

// Diatonic triad on the degree, as pitch classes.
function chordPitches(
	tonicPc: number,
	mode: AmbientMode,
	degree: number,
): readonly [number, number, number] {
	const root = (tonicPc + (mode.intervals[degree] as number)) % 12;
	const third = (tonicPc + (mode.intervals[(degree + 2) % 7] as number)) % 12;
	const fifth = (tonicPc + (mode.intervals[(degree + 4) % 7] as number)) % 12;
	return [root, third, fifth];
}

// Every candidate in the band sharing a chord pitch class, low to high.
function bandPitches(
	chord: readonly number[],
	low: number,
	high: number,
): number[] {
	const pitches: number[] = [];
	for (let midi = low; midi <= high; midi += 1) {
		if (chord.includes(midi % 12)) {
			pitches.push(midi);
		}
	}
	if (pitches.length === 0) {
		throw new Error(`No chord pitch in [${low}, ${high}]`);
	}
	return pitches;
}

// Nearest candidate to the target; ties break by rng for variety.
function nearestAmong(
	options: readonly number[],
	target: number,
	initial: Rng,
): { rng: Rng; value: number } {
	let best = Number.POSITIVE_INFINITY;
	for (const option of options) {
		best = Math.min(best, Math.abs(option - target));
	}
	const tied = options.filter((option) => Math.abs(option - target) === best);
	const step = pick(initial, tied);
	return { rng: step.rng, value: step.value };
}

// Nearest MIDI with the pitch class to the target inside the band.
function nearestWithPc(
	target: number,
	pc: number,
	band: { high: number; low: number },
	initial: Rng,
): { rng: Rng; value: number } {
	const down = target - ((((target - pc) % 12) + 12) % 12);
	const options = [down - 12, down, down + 12].filter(
		(midi) => midi >= band.low && midi <= band.high,
	);
	if (options.length === 0) {
		throw new Error(`No ${pc} pitch in [${band.low}, ${band.high}]`);
	}
	return nearestAmong(options, target, initial);
}

// Two upper pad voices with stepwise voice-leading: each tracks its own
// previous pitch, so common tones hold and motion stays small.
function pushUpper(
	events: MusicEvent[],
	initial: Rng,
	chord: readonly number[],
	upper: readonly number[] | null,
	time: number,
	duration: number,
	arc: number,
	band: { high: number; low: number },
	padLift: number,
): { rng: Rng; value: readonly number[] } {
	let rng = initial;
	const candidates = bandPitches(chord, band.low, band.high);
	const firstTarget = upper?.[0] ?? candidates[0];
	if (firstTarget === undefined) {
		throw new Error("Upper voice lost its target");
	}
	let firstPitch: number;
	if (upper === null) {
		firstPitch = firstTarget;
	} else {
		const step = nearestAmong(candidates, firstTarget, rng);
		rng = step.rng;
		firstPitch = step.value;
	}
	const rest = candidates.filter((midi) => midi !== firstPitch);
	const secondTarget = upper?.[1] ?? firstPitch + 7;
	let secondPitch: number;
	if (rest.length === 0) {
		secondPitch = firstPitch;
	} else {
		const step = nearestAmong(rest, secondTarget, rng);
		rng = step.rng;
		secondPitch = step.value;
	}
	for (const midi of [firstPitch, secondPitch]) {
		// Mid-band wash runs through a soft sine (-9): voice it slightly
		// louder than strings so pads sit together under droplets.
		const [lo, hi] = band.high <= 71 ? [0.15, 0.24] : [0.12, 0.2];
		const velocityStep = nextFloatBetween(rng, lo, hi);
		rng = velocityStep.rng;
		events.push({
			duration,
			kind: "tone",
			midi,
			time,
			velocity: clampVelocity(velocityStep.value * arc * padLift),
			voice: "pad",
		});
	}
	return { rng, value: [firstPitch, secondPitch] };
}

// Sparse droplets on a two-beat grid with frequent rests; the final phrase
// thins out and stays clear of the closing two beats so the cadence rings.
function pushDroplets(
	events: MusicEvent[],
	initial: Rng,
	mode: AmbientMode,
	start: number,
	len: number,
	final: boolean,
	density: number,
	arc: number,
	previous: number | null,
	leadLift: number,
): { rng: Rng; value: number | null } {
	let rng = initial;
	const lastSlot = start + len - (final ? 2 : 1);
	let droplet = previous;
	let count = 0;
	for (let time = start + 1; time <= lastSlot; time += 2) {
		const densityStep = nextChance(rng, density);
		rng = densityStep.rng;
		if (!densityStep.value && !(count === 0 && time + 2 > lastSlot)) {
			continue;
		}
		const candidates = bandPitches(
			mode.leadPool,
			LEAD_BAND.low,
			LEAD_BAND.high,
		);
		if (droplet === null) {
			const step = pick(rng, candidates);
			rng = step.rng;
			droplet = step.value;
		} else {
			const jitter = nextChance(rng, 0.2);
			rng = jitter.rng;
			if (jitter.value) {
				const step = pick(rng, candidates);
				rng = step.rng;
				droplet = step.value;
			} else {
				const step = nearestAmong(candidates, droplet, rng);
				rng = step.rng;
				droplet = step.value;
			}
		}
		const durationStep = nextInt(rng, 1, 4);
		rng = durationStep.rng;
		const velocityStep = nextFloatBetween(rng, 0.19, 0.33);
		rng = velocityStep.rng;
		events.push({
			duration: durationStep.value,
			kind: "tone",
			midi: droplet,
			time,
			velocity: clampVelocity(velocityStep.value * arc * leadLift),
			voice: "lead",
		});
		count += 1;
	}
	return { rng, value: droplet };
}

// The last droplet lands on the tonic, quietly: the piece ends resolved.
function resolveLead(events: MusicEvent[], tonicPc: number, initial: Rng): Rng {
	let last: Extract<MusicEvent, { kind: "tone" }> | null = null;
	for (const event of events) {
		if (event.kind === "tone" && event.voice === "lead") {
			last = event;
		}
	}
	if (last === null) {
		throw new Error("Ambient piece has no lead droplet");
	}
	const resolved = nearestWithPc(last.midi, tonicPc, LEAD_BAND, initial);
	last.midi = resolved.value;
	last.velocity = Math.max(0.05, last.velocity * 0.8);
	return resolved.rng;
}

function clampVelocity(velocity: number): number {
	return Math.min(1, Math.max(0.01, velocity));
}
