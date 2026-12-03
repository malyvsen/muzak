import type { Composition, MusicEvent } from "../compositions";
import type { SeededRandom } from "../random";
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
export function composeAmbientPiece(rng: SeededRandom): Composition {
	const tempo = rng.float(TEMPO_MIN, TEMPO_MAX);
	const tonicPc = rng.int(0, 12);
	const mode = rng.pick(MODES);
	const palette = rng.pick(PALETTES);
	const breathBeats = Math.max(2, Math.round((rng.float(2, 8) * tempo) / 60));
	// Tonic voiced low so roots start in the cello band.
	const tonicLow = 46 + ((((tonicPc - 46) % 12) + 12) % 12);

	const phrases = sketchPhrases(rng);
	const events: MusicEvent[] = [];
	let cursor = 0;
	let bass = tonicLow;
	let upper: readonly number[] | null = null;
	let droplet: number | null = null;
	for (const [index, phrase] of phrases.entries()) {
		const final = index === phrases.length - 1;
		const arc = index === 0 ? 0.7 : final ? 0.55 : 1.1;
		const chord = chordPitches(tonicPc, mode, phrase.degree);
		bass = nearestWithPc(bass, chord[0], LOW_BAND, rng);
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
			if (bass + 7 <= LOW_BAND.high) {
				events.push({
					duration: padDuration,
					kind: "tone",
					midi: bass + 7,
					time: cursor,
					velocity: rng.float(0.1, 0.14) * arc,
					voice: "pad",
				});
			}
			upper = pushUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				HIGH_BAND,
			);
		} else if (palette === "wash") {
			upper = pushUpper(
				events,
				rng,
				chord,
				upper,
				cursor,
				padDuration,
				arc,
				MID_BAND,
			);
		}
		droplet = pushDroplets(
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
	resolveLead(events, tonicPc, rng);
	return { beats: cursor + breathBeats, events, tempo };
}

interface Phrase {
	degree: number;
	len: number;
}

function sketchPhrases(rng: SeededRandom): Phrase[] {
	const degrees = [0];
	let degree = 0;
	while (degrees.length < MAX_PHRASES) {
		if (degrees.length >= MIN_PHRASES && rng.chance(CADENCE_CHANCE)) {
			break;
		}
		degree = Math.min(6, Math.max(0, degree + rng.pick([-2, -1, -1, 1, 1, 2])));
		degrees.push(degree);
	}
	degrees.push(0);
	return degrees.map((d) => ({
		degree: d,
		len: rng.int(PHRASE_LEN_MIN, PHRASE_LEN_MAX + 1),
	}));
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
	rng: SeededRandom,
): number {
	let best = Number.POSITIVE_INFINITY;
	for (const option of options) {
		best = Math.min(best, Math.abs(option - target));
	}
	const tied = options.filter((option) => Math.abs(option - target) === best);
	return rng.pick(tied);
}

// Nearest MIDI with the pitch class to the target inside the band.
function nearestWithPc(
	target: number,
	pc: number,
	band: { high: number; low: number },
	rng: SeededRandom,
): number {
	const down = target - ((((target - pc) % 12) + 12) % 12);
	const options = [down - 12, down, down + 12].filter(
		(midi) => midi >= band.low && midi <= band.high,
	);
	if (options.length === 0) {
		throw new Error(`No ${pc} pitch in [${band.low}, ${band.high}]`);
	}
	return nearestAmong(options, target, rng);
}

// Two upper pad voices with stepwise voice-leading: each tracks its own
// previous pitch, so common tones hold and motion stays small.
function pushUpper(
	events: MusicEvent[],
	rng: SeededRandom,
	chord: readonly number[],
	upper: readonly number[] | null,
	time: number,
	duration: number,
	arc: number,
	band: { high: number; low: number },
): readonly number[] {
	const candidates = bandPitches(chord, band.low, band.high);
	const firstTarget = upper?.[0] ?? candidates[0];
	if (firstTarget === undefined) {
		throw new Error("Upper voice lost its target");
	}
	const firstPitch =
		upper === null ? firstTarget : nearestAmong(candidates, firstTarget, rng);
	const rest = candidates.filter((midi) => midi !== firstPitch);
	const secondTarget = upper?.[1] ?? firstPitch + 7;
	const secondPitch =
		rest.length === 0 ? firstPitch : nearestAmong(rest, secondTarget, rng);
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
function pushDroplets(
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
		const candidates = bandPitches(
			mode.leadPool,
			LEAD_BAND.low,
			LEAD_BAND.high,
		);
		droplet =
			droplet === null || rng.chance(0.2)
				? rng.pick(candidates)
				: nearestAmong(candidates, droplet, rng);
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
function resolveLead(
	events: MusicEvent[],
	tonicPc: number,
	rng: SeededRandom,
): void {
	let last: Extract<MusicEvent, { kind: "tone" }> | null = null;
	for (const event of events) {
		if (event.kind === "tone" && event.voice === "lead") {
			last = event;
		}
	}
	if (last === null) {
		throw new Error("Ambient piece has no lead droplet");
	}
	const resolved = nearestWithPc(last.midi, tonicPc, LEAD_BAND, rng);
	last.midi = resolved;
	last.velocity = Math.max(0.05, last.velocity * 0.8);
}
