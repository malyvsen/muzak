import type { GenreId } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
import { composePopPiece } from "./pop/compose";
import { createSeededRandom, randomSeed, type SeededRandom } from "./random";
import { composeSonatina, SONATINA_DEFAULT_SEED } from "./sonatina/compose";
import { composeTechno } from "./techno/compose";

// "lead" is the upper line (melody or chordal stabs) and "pad" the sustained
// comp; "bass" is the low line; "trumpet" is the independent jazz lead.
// Techno colours reuse "pad" for sampled bass and add piano/cello/violin
// voices so the superset graph can route each sampler by voice.
export type Voice =
	| "bass"
	| "lead"
	| "pad"
	| "trumpet"
	| "piano"
	| "cello"
	| "violin";

export type MusicEvent =
	| {
			duration: number;
			kind: "tone";
			midi: number;
			time: number;
			velocity: number;
			voice: Voice;
	  }
	| { kind: "clap" | "hat" | "kick"; time: number; velocity: number };

// Events are listed in any order, but Tone's monophonic voices assert
// non-decreasing start times, so the engine dispatches through this sort.
export function orderEventsByTime(events: readonly MusicEvent[]): MusicEvent[] {
	return [...events].sort((a, b) => a.time - b.time);
}

export interface Composition {
	beats: number;
	events: MusicEvent[];
	tempo: number;
}

// compositionForGenre is the seam where long-form generative composers plug
// in: sonatina, nocturne, jazz, techno, pop, and ambient compose fresh
// pieces, the rest return one frozen piece per genre.
const COMPOSITIONS: Record<GenreId, () => Composition> = {
	ambient: ambientComposition,
	jazz: jazzComposition,
	nocturne: nocturneComposition,
	pop: popComposition,
	sonatina: sonatinaComposition,
	techno: () => composeTechno(),
};

export function compositionForGenre(id: GenreId): Composition {
	return COMPOSITIONS[id]();
}

function sonatinaComposition(): Composition {
	return composeSonatina(SONATINA_DEFAULT_SEED);
}

function nocturneComposition(): Composition {
	return composeNocturne();
}

function jazzComposition(): Composition {
	return composeJazz();
}

// Generative ambient: each piece picks its own key, palette, tempo, and
// form, then ends on a cadence decision with a silent breath. Beats emerge
// from the form; only a safety cap bounds them.
export type AmbientPiece = Composition;

export function composeAmbientPiece(rng: SeededRandom): AmbientPiece {
	const tempo = rng.float(52, 68);
	const tonicPc = rng.int(0, 12);
	const mode = rng.pick(AMBIENT_MODES);
	const palette = rng.pick(AMBIENT_PALETTES);
	const breathBeats = Math.max(2, Math.round((rng.float(2, 8) * tempo) / 60));
	// Tonic voiced low so roots start in the cello band.
	const tonicLow = 46 + ((((tonicPc - 46) % 12) + 12) % 12);

	const phrases = sketchAmbientPhrases(rng);
	const events: MusicEvent[] = [];
	let cursor = 0;
	let bass = tonicLow;
	let upper: readonly number[] | null = null;
	let droplet: number | null = null;
	for (const [index, phrase] of phrases.entries()) {
		const final = index === phrases.length - 1;
		const arc = index === 0 ? 0.7 : final ? 0.55 : 1.1;
		const chord = ambientChordPitches(tonicPc, mode, phrase.degree);
		bass = nearestAmbientPitch(
			bass,
			chord[0],
			AMBIENT_LOW_BAND.low,
			AMBIENT_LOW_BAND.high,
			rng,
		);
		const padDuration = phrase.len + (final ? breathBeats : 1);
		events.push({
			duration: padDuration,
			kind: "tone",
			midi: bass,
			time: cursor,
			velocity: rng.float(0.1, 0.14) * arc,
			voice: "pad",
		});
		if (palette === "strings") {
			if (bass + 7 <= 60) {
				events.push({
					duration: padDuration,
					kind: "tone",
					midi: bass + 7,
					time: cursor,
					velocity: rng.float(0.1, 0.14) * arc,
					voice: "pad",
				});
			}
			upper = pushAmbientUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				AMBIENT_HIGH_BAND,
			);
		} else if (palette === "wash") {
			upper = pushAmbientUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				AMBIENT_MID_BAND,
			);
		}
		droplet = pushAmbientDroplets(
			events,
			rng,
			mode,
			cursor,
			phrase.len,
			final,
			index === 0 ? 0.22 : final ? 0.18 : 0.4,
			arc,
			droplet,
		);
		cursor += phrase.len;
	}
	resolveAmbientLead(events, tonicPc);
	return { beats: cursor + breathBeats, events, tempo };
}

type AmbientPalette = "droplets" | "strings" | "wash";

const AMBIENT_PALETTES: readonly AmbientPalette[] = [
	"droplets",
	"strings",
	"wash",
];

interface AmbientMode {
	intervals: readonly number[];
	leadPool: readonly number[];
}

// Major/lydian pair with the major pentatonic (a subset of both, so the lead
// never fights the pads); dorian pairs with the minor pentatonic.
const AMBIENT_MODES: readonly AmbientMode[] = [
	{ intervals: [0, 2, 4, 5, 7, 9, 11], leadPool: [0, 2, 4, 7, 9] },
	{ intervals: [0, 2, 4, 6, 7, 9, 11], leadPool: [0, 2, 4, 7, 9] },
	{ intervals: [0, 2, 3, 5, 7, 9, 10], leadPool: [0, 3, 5, 7, 10] },
];

// Register bands double as the voice-bank routing contract (see voices):
// low pads feed the cello, high pads the violin, mid pads the sine wash,
// and the lead always feeds the piano. Every band sits inside sampled
// ranges (cello 36–60, piano 60–91, violin 72–84) so coverage stays whole.
const AMBIENT_LOW_BAND = { high: 60, low: 40 };
const AMBIENT_MID_BAND = { high: 71, low: 61 };
const AMBIENT_HIGH_BAND = { high: 84, low: 72 };
const AMBIENT_LEAD_BAND = { high: 89, low: 65 };

interface AmbientPhrase {
	degree: number;
	len: number;
}

// A few establishing phrases, then each further phrase may cadence; the
// final tonic phrase always resolves. Phrases are 4–8 beats, capped at ten
// developing phrases so runaway pieces are impossible.
const AMBIENT_MIN_PHRASES = 4;
const AMBIENT_MAX_PHRASES = 10;
const AMBIENT_CADENCE_CHANCE = 0.35;

function sketchAmbientPhrases(rng: SeededRandom): AmbientPhrase[] {
	const degrees = [0];
	let degree = 0;
	while (degrees.length < AMBIENT_MAX_PHRASES) {
		if (
			degrees.length >= AMBIENT_MIN_PHRASES &&
			rng.chance(AMBIENT_CADENCE_CHANCE)
		) {
			break;
		}
		degree = Math.min(6, Math.max(0, degree + rng.pick([-2, -1, -1, 1, 1, 2])));
		degrees.push(degree);
	}
	degrees.push(0);
	return degrees.map((d) => ({ degree: d, len: rng.int(4, 9) }));
}

// Diatonic triad on the degree, as pitch classes.
function ambientChordPitches(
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
function ambientBandPitches(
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
function nearestAmbientPitch(
	target: number,
	pc: number,
	low: number,
	high: number,
	rng: SeededRandom,
): number {
	const down = target - ((((target - pc) % 12) + 12) % 12);
	const options = [down - 12, down, down + 12].filter(
		(midi) => midi >= low && midi <= high,
	);
	if (options.length === 0) {
		throw new Error(`No ${pc} pitch in [${low}, ${high}]`);
	}
	return pickNearestAmbient(options, target, rng);
}

function pickNearestAmbient(
	options: readonly number[],
	target: number,
	rng: SeededRandom,
): number {
	let best = Number.POSITIVE_INFINITY;
	for (const option of options) {
		best = Math.min(best, Math.abs(option - target));
	}
	const tied = options.filter((option) => Math.abs(option - target) === best);
	return rng.pick(tied);
}

// Two upper pad voices with stepwise voice-leading: each tracks its own
// previous pitch, so common tones hold and motion stays small.
function pushAmbientUpper(
	events: MusicEvent[],
	rng: SeededRandom,
	chord: readonly number[],
	upper: readonly number[] | null,
	time: number,
	duration: number,
	arc: number,
	band: { high: number; low: number },
): readonly number[] {
	const candidates = ambientBandPitches(chord, band.low, band.high);
	const firstTarget = upper?.[0] ?? candidates[0];
	if (firstTarget === undefined) {
		throw new Error("Upper voice lost its target");
	}
	const firstPitch =
		upper === null
			? firstTarget
			: pickNearestAmbient(candidates, firstTarget, rng);
	const rest = candidates.filter((midi) => midi !== firstPitch);
	const secondTarget = upper?.[1] ?? firstPitch + 7;
	const secondPitch =
		rest.length === 0
			? firstPitch
			: pickNearestAmbient(rest, secondTarget, rng);
	for (const midi of [firstPitch, secondPitch]) {
		events.push({
			duration,
			kind: "tone",
			midi,
			time,
			velocity: rng.float(0.12, 0.2) * arc,
			voice: "pad",
		});
	}
	return [firstPitch, secondPitch];
}

// Sparse droplets on a two-beat grid with frequent rests; the final phrase
// thins out and stays clear of the closing two beats so the cadence rings.
function pushAmbientDroplets(
	events: MusicEvent[],
	rng: SeededRandom,
	mode: AmbientMode,
	start: number,
	len: number,
	final: boolean,
	density: number,
	arc: number,
	previous: number | null,
): number | null {
	const lastSlot = start + len - (final ? 2 : 1);
	let droplet = previous;
	let count = 0;
	for (let time = start + 1; time <= lastSlot; time += 2) {
		if (!rng.chance(density) && !(count === 0 && time + 2 > lastSlot)) {
			continue;
		}
		const candidates = ambientBandPitches(
			mode.leadPool,
			AMBIENT_LEAD_BAND.low,
			AMBIENT_LEAD_BAND.high,
		);
		droplet =
			droplet === null || rng.chance(0.2)
				? rng.pick(candidates)
				: pickNearestAmbient(candidates, droplet, rng);
		events.push({
			duration: rng.int(1, 4),
			kind: "tone",
			midi: droplet,
			time,
			velocity: rng.float(0.16, 0.3) * arc,
			voice: "lead",
		});
		count += 1;
	}
	return droplet;
}

// The last droplet lands on the tonic, quietly: the piece ends resolved.
function resolveAmbientLead(events: MusicEvent[], tonicPc: number): void {
	let last: Extract<MusicEvent, { kind: "tone" }> | null = null;
	for (const event of events) {
		if (event.kind === "tone" && event.voice === "lead") {
			last = event;
		}
	}
	if (last === null) {
		throw new Error("Ambient piece has no lead droplet");
	}
	const down = last.midi - ((((last.midi - tonicPc) % 12) + 12) % 12);
	const options = [down - 12, down, down + 12].filter(
		(midi) => midi >= AMBIENT_LEAD_BAND.low && midi <= AMBIENT_LEAD_BAND.high,
	);
	if (options.length === 0) {
		throw new Error("Tonic unreachable in the lead band");
	}
	let best: number | null = null;
	for (const option of options) {
		if (
			best === null ||
			Math.abs(option - last.midi) < Math.abs(best - last.midi)
		) {
			best = option;
		}
	}
	if (best === null) {
		throw new Error("Tonic unreachable in the lead band");
	}
	last.midi = best;
	last.velocity = Math.max(0.05, last.velocity * 0.8);
}

function ambientComposition(): Composition {
	return composeAmbientPiece(createSeededRandom(randomSeed()));
}

// Each call writes a fresh whole song (key, tempo, form, harmony); the
// engine chains them so pop plays as audible back-to-back songs.
function popComposition(): Composition {
	return composePopPiece(Math.floor(Math.random() * 2 ** 31));
}
