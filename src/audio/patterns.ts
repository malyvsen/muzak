import type { GenreId } from "./genres";

export type Rng = () => number;

// "lead" is the upper melodic line in every genre: the nocturne piano, the
// sonatina violin, the jazz comp chords, ambient pings, techno stabs.
// "trumpet" is the independent jazz lead, emitted by the pattern itself.
export type Voice = "bass" | "lead" | "pad" | "trumpet";

// Chordal lines resolve to polyphonic instruments; mono lines assert
// single-note use loudly so a future chord cannot reach a mono voice.
export const POLYPHONIC_VOICES: ReadonlySet<Voice> = new Set(["lead", "pad"]);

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

export const SCALE: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export const PENTATONIC: readonly number[] = [0, 2, 4, 7, 9];

const ROOT_MIDI = 60;

const CHORDS: readonly (readonly number[])[] = [
	[0, 4, 7, 11],
	[9, 12, 16, 19],
	[5, 9, 12, 16],
	[7, 11, 14, 17],
];

const BASS_ROOTS: readonly number[] = [36, 33, 29, 31];

export const LOOP_BEATS: Record<GenreId, number> = {
	sonatina: 32,
	nocturne: 16,
	jazz: 16,
	ambient: 16,
	techno: 16,
	pop: 16,
};

export function patternForGenre(id: GenreId): (rng: Rng) => MusicEvent[] {
	switch (id) {
		case "sonatina":
			return sonatinaPattern;
		case "nocturne":
			return nocturnePattern;
		case "jazz":
			return jazzPattern;
		case "ambient":
			return ambientPattern;
		case "techno":
			return technoPattern;
		case "pop":
			return popPattern;
		default: {
			const exhaustive: never = id;
			throw new Error(`Unknown genre: ${String(exhaustive)}`);
		}
	}
}

export function sonatinaPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickPianoProgression(rng, 8);
	for (let bar = 0; bar < 8; bar += 1) {
		const func = at(progression, bar);
		const root = FUNCTION_ROOTS[func];
		const third = root + FUNCTION_THIRDS[func];
		const fifth = root + PERFECT_FIFTH;
		const alberti = [root, fifth, third, fifth, root, fifth, third, fifth];
		const middleBar = isSonatinaMiddleBar(bar);
		for (let step = 0; step < 8; step += 1) {
			events.push({
				duration: 0.4,
				kind: "tone",
				midi: at(alberti, step),
				time: bar * 4 + step * 0.5,
				velocity: 0.48 + (middleBar ? 0.08 : 0) + (step === 0 ? 0.1 : 0),
				voice: "bass",
			});
		}
	}
	for (const lead of sonatinaLeadDegrees(rng, progression)) {
		const time = lead.bar * 4 + lead.offset;
		events.push({
			duration: lead.duration * 0.9,
			kind: "tone",
			midi: degreeToMidi(lead.degree, ROOT_MIDI),
			time,
			velocity:
				0.58 +
				(isSonatinaMiddleBar(lead.bar) ? 0.07 : 0) +
				(lead.offset === 0 ? 0.08 : 0),
			voice: "lead",
		});
	}
	return events;
}

function isSonatinaMiddleBar(bar: number): boolean {
	return bar % 4 === 1 || bar % 4 === 2;
}

interface SonatinaSlot {
	bar: number;
	duration: number;
	offset: number;
	strong: boolean;
}

interface SonatinaLeadNote {
	bar: number;
	duration: number;
	degree: number;
	offset: number;
}

function sonatinaLeadDegrees(
	rng: Rng,
	progression: readonly PianoFunction[],
): SonatinaLeadNote[] {
	const slots = sonatinaRhythmSlots(rng);
	// Denser rhythms corner the greedy fill more often, so redraw the
	// pitches (never the rhythm) until the guards all pass.
	for (let attempt = 0; attempt < 20; attempt += 1) {
		const degrees = tryAssignSonatinaDegrees(rng, slots, progression);
		if (degrees !== undefined) {
			return slots.map((slot, index) => ({
				bar: slot.bar,
				duration: slot.duration,
				degree: sonatinaDegreeAt(degrees, index),
				offset: slot.offset,
			}));
		}
	}
	throw new Error("Sonatina voice-leading dead-ended after 20 attempts");
}

function sonatinaRhythmSlots(rng: Rng): SonatinaSlot[] {
	// Rests are trailing silence, never slots. The half cadence always
	// breathes; the final and at most one motion bar per half may breathe.
	const breathe = pickSonatinaBreathBars(rng);
	const slots: SonatinaSlot[] = [];
	for (let bar = 0; bar < 8; bar += 1) {
		for (const note of sonatinaShapeForBar(bar, rng, breathe.has(bar))) {
			slots.push({
				bar,
				duration: note.duration,
				offset: note.offset,
				strong: note.offset === 0 || note.offset === 2,
			});
		}
	}
	return slots;
}

function pickSonatinaBreathBars(rng: Rng): Set<number> {
	const breathe = new Set<number>();
	if (rng() < 0.5) {
		breathe.add(7);
	}
	for (const half of [
		[1, 2],
		[5, 6],
	] as const) {
		if (rng() < 0.5) {
			breathe.add(pick(rng, half));
		}
	}
	return breathe;
}

function tryAssignSonatinaDegrees(
	rng: Rng,
	slots: readonly SonatinaSlot[],
	progression: readonly PianoFunction[],
): Map<number, number> | undefined {
	const degrees = new Map<number, number>();
	const finalIndex = slots.length - 1;
	// Anchors first: every strong beat lands on the closest triad tone,
	// moving to a new pitch when two strong beats touch.
	let prevAnchor: number | undefined;
	for (const [index, slot] of slots.entries()) {
		if (!slot.strong || index === finalIndex) {
			continue;
		}
		const mustMove = index > 0 && at(slots, index - 1).strong;
		const anchor = pickSonatinaAnchor(
			rng,
			triadTones(at(progression, slot.bar)),
			prevAnchor,
			mustMove,
		);
		degrees.set(index, anchor);
		prevAnchor = anchor;
	}
	// Then fill the weak beats that do not touch the final resolve.
	// Slots within two of the final stay for after the resolve so the
	// triple guard sees the resolve itself.
	for (const [index, slot] of slots.entries()) {
		if (index === finalIndex || slot.strong || degrees.has(index)) {
			continue;
		}
		if (index + 1 === finalIndex || index + 2 === finalIndex) {
			continue;
		}
		if (!fillSonatinaWeak(rng, slots, degrees, progression, index)) {
			return undefined;
		}
	}
	if (prevAnchor === undefined) {
		return undefined;
	}
	const resolvePool = RESOLVE_DEGREES.filter(
		(candidate) =>
			sonatinaWithinFourth(candidate, prevAnchor) &&
			!sonatinaMakesTriple(degrees, finalIndex, candidate),
	);
	if (resolvePool.length === 0) {
		return undefined;
	}
	degrees.set(finalIndex, pickClosestDegree(rng, resolvePool, prevAnchor));
	// Finally fill the weak beats around the resolve.
	for (const [index, slot] of slots.entries()) {
		if (slot.strong || degrees.has(index)) {
			continue;
		}
		if (!fillSonatinaWeak(rng, slots, degrees, progression, index)) {
			return undefined;
		}
	}
	return degrees;
}

function pickSonatinaAnchor(
	rng: Rng,
	tones: readonly number[],
	prev: number | undefined,
	mustMove: boolean,
): number {
	if (prev === undefined) {
		return pickStartDegree(rng, [9, 10, 11], tones);
	}
	if (mustMove) {
		const moves = sonatinaChordDegrees(tones).filter(
			(candidate) =>
				candidate !== prev && sonatinaWithinFourth(candidate, prev),
		);
		if (moves.length > 0) {
			return pickClosestDegree(rng, moves, prev);
		}
	}
	return pickClosestDegree(rng, sonatinaChordDegrees(tones), prev);
}

function fillSonatinaWeak(
	rng: Rng,
	slots: readonly SonatinaSlot[],
	degrees: Map<number, number>,
	progression: readonly PianoFunction[],
	index: number,
): boolean {
	const prev = sonatinaDegreeAt(degrees, index - 1);
	let nextPos: number | undefined;
	let next: number | undefined;
	for (let j = index + 1; j < slots.length; j += 1) {
		const candidate = degrees.get(j);
		if (candidate !== undefined) {
			nextPos = j;
			next = candidate;
			break;
		}
	}
	if (nextPos === undefined || next === undefined) {
		throw new Error(`Sonatina weak at slot ${index} has no resolution target`);
	}
	const step =
		nextPos === index + 1
			? sonatinaFillDegree(rng, slots, degrees, progression, index, prev, next)
			: sonatinaGapDegree(rng, degrees, index, prev, next, nextPos);
	if (step === undefined) {
		return false;
	}
	degrees.set(index, step);
	return true;
}

function sonatinaGapDegree(
	rng: Rng,
	degrees: ReadonlyMap<number, number>,
	index: number,
	prev: number,
	next: number,
	nextPos: number,
): number | undefined {
	const remainingAfter = nextPos - index - 1;
	if (prev === next) {
		const valid = sonatinaNeighborOptions(prev).filter(
			(candidate) =>
				Math.abs(next - candidate) <= remainingAfter &&
				!sonatinaMakesTriple(degrees, index, candidate),
		);
		if (valid.length === 0) {
			return undefined;
		}
		return pick(rng, valid);
	}
	const step = Math.sign(next - prev);
	for (const candidate of [prev + step, prev, prev - step]) {
		if (candidate < MELODY_MIN || candidate > MELODY_MAX) {
			continue;
		}
		if (Math.abs(next - candidate) > remainingAfter) {
			continue;
		}
		if (sonatinaMakesTriple(degrees, index, candidate)) {
			continue;
		}
		return candidate;
	}
	return undefined;
}

function pickClosestDegree(
	rng: Rng,
	candidates: readonly number[],
	prev: number,
): number {
	let best = Number.POSITIVE_INFINITY;
	for (const candidate of candidates) {
		best = Math.min(best, Math.abs(candidate - prev));
	}
	return pick(
		rng,
		candidates.filter((candidate) => Math.abs(candidate - prev) === best),
	);
}

function sonatinaWithinFourth(a: number, b: number): boolean {
	return Math.abs(degreeToMidi(a, ROOT_MIDI) - degreeToMidi(b, ROOT_MIDI)) <= 5;
}

function sonatinaChordDegrees(tones: readonly number[]): number[] {
	const out: number[] = [];
	for (let degree = MELODY_MIN; degree <= MELODY_MAX; degree += 1) {
		if (tones.includes(((degree % 7) + 7) % 7)) {
			out.push(degree);
		}
	}
	return out;
}

function sonatinaFillDegree(
	rng: Rng,
	slots: readonly SonatinaSlot[],
	degrees: ReadonlyMap<number, number>,
	progression: readonly PianoFunction[],
	index: number,
	prev: number,
	next: number,
): number | undefined {
	if (prev === next) {
		const options = sonatinaNeighborOptions(prev);
		if (options.length === 0) {
			return undefined;
		}
		return pick(rng, options);
	}
	if (Math.abs(prev - next) === 2) {
		return (prev + next) / 2;
	}
	if (Math.abs(prev - next) !== 1) {
		return prev + Math.sign(next - prev);
	}
	// Adjacent anchors: repeat one side without making three in a row.
	const nextRepeats = degrees.get(index + 2) === next;
	for (const option of nextRepeats ? [prev, next] : [next, prev]) {
		if (!sonatinaMakesTriple(degrees, index, option)) {
			return option;
		}
	}
	const func = at(progression, at(slots, index).bar);
	const chordOptions = sonatinaChordDegrees(triadTones(func)).filter(
		(degree) =>
			degree !== prev &&
			degree !== next &&
			sonatinaWithinFourth(degree, prev) &&
			sonatinaWithinFourth(degree, next) &&
			!sonatinaMakesTriple(degrees, index, degree),
	);
	if (chordOptions.length > 0) {
		return pickClosestDegree(rng, chordOptions, prev);
	}
	return undefined;
}

function sonatinaNeighborOptions(degree: number): number[] {
	return [degree - 1, degree + 1].filter(
		(candidate) => candidate >= MELODY_MIN && candidate <= MELODY_MAX,
	);
}

function sonatinaMakesTriple(
	degrees: ReadonlyMap<number, number>,
	index: number,
	candidate: number,
): boolean {
	if (
		degrees.get(index - 1) === candidate &&
		degrees.get(index - 2) === candidate
	) {
		return true;
	}
	return (
		degrees.get(index + 1) === candidate && degrees.get(index + 2) === candidate
	);
}

function sonatinaDegreeAt(
	degrees: ReadonlyMap<number, number>,
	index: number,
): number {
	const degree = degrees.get(index);
	if (degree === undefined) {
		throw new Error(`Missing sonatina degree at slot ${index}`);
	}
	return degree;
}

export function nocturnePattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickPianoProgression(rng, 4);
	for (let bar = 0; bar < 4; bar += 1) {
		const func = at(progression, bar);
		const root = FUNCTION_ROOTS[func];
		const fifth = root + PERFECT_FIFTH;
		const tenth = root + FUNCTION_THIRDS[func] + 12;
		const chordTones = [root, fifth, tenth];
		for (let beat = 0; beat < 4; beat += 1) {
			for (let sub = 0; sub < 3; sub += 1) {
				const time = bar * 4 + beat + sub / 3;
				events.push({
					duration: 1.5,
					kind: "tone",
					midi: at(chordTones, sub),
					time,
					velocity: 0.3 + 0.12 * phraseArch(time) + (sub === 0 ? 0.04 : 0),
					voice: "bass",
				});
			}
		}
	}
	const drafts: NocturneDraft[] = [];
	let degree = pickStartDegree(
		rng,
		[10, 11, 12],
		triadTones(at(progression, 0)),
	);
	for (let bar = 0; bar < 4; bar += 1) {
		const func = at(progression, bar);
		const shape = pick(rng, NOCTURNE_SHAPES);
		const isFinalBar = bar === 3;
		for (let index = 0; index < shape.length; index += 1) {
			const note = at(shape, index);
			const isStrong = note.offset === 0 || note.offset === 2;
			let duration = note.duration * 0.95;
			if (isFinalBar && index === shape.length - 1) {
				degree = pick(rng, RESOLVE_DEGREES);
				duration = 3;
			} else if (isStrong) {
				degree = nearbyChordTone(rng, degree, triadTones(func));
			} else {
				degree = stepPianoMelody(rng, degree, func, false);
			}
			const time = bar * 4 + note.offset;
			drafts.push({
				duration,
				midi: degreeToMidi(degree, ROOT_MIDI),
				time,
				velocity: 0.45 + 0.2 * phraseArch(time),
			});
		}
	}
	insertGraceNote(rng, drafts);
	for (const draft of drafts) {
		events.push({
			duration: draft.duration,
			kind: "tone",
			midi: draft.midi,
			time: draft.time,
			velocity: draft.velocity,
			voice: "lead",
		});
	}
	return events;
}

// Bar zero always sounds the full trio; comp and trumpet each rest a
// different later bar, so the loop has no thin opening or bass-only bar.
export function jazzPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickJazzProgression(rng);
	events.push(...walkJazzBass(rng, progression));
	const comp = compJazzVoicings(rng, progression);
	events.push(...comp.events);
	events.push(...leadJazzTrumpet(rng, progression, comp.restBar));
	return events;
}

// Patterns emit in any order, but Tone's monophonic voices assert
// non-decreasing start times, so the engine dispatches through this sort.
export function orderEventsByTime(events: readonly MusicEvent[]): MusicEvent[] {
	return [...events].sort((a, b) => a.time - b.time);
}

export function ambientPattern(rng: Rng): MusicEvent[] {
	const harmony = ambientHarmony(rng);
	return [...ambientPads(harmony), ...ambientLead(rng)];
}

function ambientHarmony(rng: Rng): PianoFunction[] {
	const progression = pickPianoProgression(rng, 4);
	const home = at(progression, 0);
	return [home, home, at(progression, 2), at(progression, 3)];
}

const FUNCTION_CHORDS: Record<PianoFunction, readonly number[]> = {
	I: at(CHORDS, 0),
	vi: at(CHORDS, 1),
	IV: at(CHORDS, 2),
	V: at(CHORDS, 3),
};

function ambientPads(harmony: readonly PianoFunction[]): MusicEvent[] {
	const events: MusicEvent[] = [];
	const home = at(harmony, 0);
	events.push({
		duration: LOOP_BEATS.ambient,
		kind: "tone",
		midi: ROOT_MIDI - 24 + at(FUNCTION_CHORDS[home], 0),
		time: 0,
		velocity: 0.2,
		voice: "pad",
	});
	for (const [bar, func] of harmony.entries()) {
		const chord = FUNCTION_CHORDS[func];
		const time = bar * 4;
		const swell = phraseArch(time);
		const duration = 6 + 2 * swell;
		const velocity = 0.26 + 0.1 * swell;
		for (const [index, semis] of chord.entries()) {
			// Bar 1 restates bar 0's harmony with an inner voice up an octave
			// so the static bars shimmer instead of standing still.
			const lift = bar === 1 && index === 1 ? 12 : 0;
			events.push({
				duration,
				kind: "tone",
				midi: ROOT_MIDI + 12 + semis + lift,
				time,
				velocity,
				voice: "pad",
			});
		}
	}
	return events;
}

const MIN_PING_GAP = 3;

const PENTA_STEPS: readonly number[] = [-1, 1];

function ambientLead(rng: Rng): MusicEvent[] {
	const count = 1 + Math.floor(rng() * 3);
	const times = sparsePingTimes(rng, count);
	let degree = 5 + Math.floor(rng() * 3);
	return times.map((time) => {
		degree += pick(rng, PENTA_STEPS);
		return {
			duration: 2 + Math.floor(rng() * 3),
			kind: "tone",
			midi: degreeToMidi(degree, ROOT_MIDI + 24, PENTATONIC),
			time,
			velocity: 0.2 + 0.1 * phraseArch(time),
			voice: "lead",
		} as const;
	});
}

function sparsePingTimes(rng: Rng, count: number): number[] {
	const times: number[] = [];
	let earliest = 0;
	for (let remaining = count; remaining > 0; remaining -= 1) {
		const latest = LOOP_BEATS.ambient - 1 - (remaining - 1) * MIN_PING_GAP;
		const time = earliest + Math.floor(rng() * (latest - earliest + 1));
		times.push(time);
		earliest = time + MIN_PING_GAP;
	}
	return times;
}

const TECHNO_BARS: readonly { chord: readonly number[]; root: number }[] = [
	{ chord: at(CHORDS, 1), root: at(BASS_ROOTS, 1) },
	{ chord: at(CHORDS, 2), root: at(BASS_ROOTS, 2) },
	{ chord: at(CHORDS, 0), root: at(BASS_ROOTS, 0) },
	{ chord: at(CHORDS, 3), root: at(BASS_ROOTS, 3) },
];

export function technoPattern(rng: Rng): MusicEvent[] {
	return [...technoDrums(), ...technoBass(rng), ...technoStabs(rng)];
}

function technoDrums(): MusicEvent[] {
	const drums: MusicEvent[] = [];
	for (let beat = 0; beat < 16; beat += 1) {
		drums.push({
			kind: "kick",
			time: beat,
			velocity: beat % 4 === 0 ? 1 : 0.9,
		});
	}
	for (let bar = 0; bar < TECHNO_BARS.length; bar += 1) {
		for (const offset of [1, 3]) {
			drums.push({ kind: "clap", time: bar * 4 + offset, velocity: 0.8 });
		}
	}
	for (let beat = 0; beat < 16; beat += 1) {
		drums.push({
			kind: "hat",
			time: beat + 0.5,
			velocity: beat % 2 === 1 ? 0.75 : 0.6,
		});
	}
	return drums;
}

function technoBass(rng: Rng): MusicEvent[] {
	const bass: MusicEvent[] = [];
	for (let step = 0; step < 64; step += 1) {
		const root = at(TECHNO_BARS, Math.floor(step / 16)).root;
		const lift = step % 8 === 7 || rng() < 0.1 ? 12 : 0;
		bass.push({
			duration: 0.22,
			kind: "tone",
			midi: root + lift,
			time: step * 0.25,
			velocity: step % 4 === 0 ? 0.7 : 0.45,
			voice: "bass",
		});
	}
	return bass;
}

function technoStabs(rng: Rng): MusicEvent[] {
	const slots: { chord: readonly number[]; time: number }[] = [];
	for (const [bar, { chord }] of TECHNO_BARS.entries()) {
		for (const offset of [1.5, 3.5]) {
			slots.push({ chord, time: bar * 4 + offset });
		}
	}
	const kept = slots.filter(() => rng() >= 0.25);
	const chosen = kept.length >= 2 ? kept : slots.slice(0, 2);
	const stabs: MusicEvent[] = [];
	for (const slot of chosen) {
		for (const semis of slot.chord.slice(0, 3)) {
			stabs.push({
				duration: 0.18,
				kind: "tone",
				midi: ROOT_MIDI + 12 + semis,
				time: slot.time,
				velocity: 0.5,
				voice: "lead",
			});
		}
	}
	return stabs;
}

export function popPattern(rng: Rng): MusicEvent[] {
	const progression = pickPianoProgression(rng, 4);
	return [
		...popDrums(),
		...popCello(progression),
		...popPianoStabs(rng, progression),
		...popViolinLine(rng, progression),
	];
}

function popDrums(): MusicEvent[] {
	const drums: MusicEvent[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		drums.push({ kind: "kick", time: bar * 4, velocity: 0.7 });
		drums.push({ kind: "kick", time: bar * 4 + 2, velocity: 0.6 });
		drums.push({ kind: "clap", time: bar * 4 + 1, velocity: 0.5 });
		drums.push({ kind: "clap", time: bar * 4 + 3, velocity: 0.5 });
	}
	for (let beat = 0; beat < 16; beat += 1) {
		drums.push({
			kind: "hat",
			time: beat + 0.5,
			velocity: beat % 2 === 1 ? 0.45 : 0.35,
		});
	}
	return drums;
}

// Plucked-cello eighth ostinato around the bar root (up an octave into
// the cello C2–C4 range): root–fifth–octave shapes, accented downbeats.
function popCello(progression: readonly PianoFunction[]): MusicEvent[] {
	const bass: MusicEvent[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		const root = FUNCTION_ROOTS[at(progression, bar)] + 12;
		const shape = [root, root + 7, root + 12, root + 7];
		for (let step = 0; step < 8; step += 1) {
			const midi = at(shape, step % shape.length);
			bass.push({
				duration: 0.35,
				kind: "tone",
				midi,
				time: bar * 4 + step * 0.5,
				velocity: step === 0 ? 0.62 : 0.48,
				voice: "bass",
			});
		}
	}
	return bass;
}

function popPianoStabs(
	rng: Rng,
	progression: readonly PianoFunction[],
): MusicEvent[] {
	const voicings = choosePopCompVoicings(progression, rng);
	const stabs: MusicEvent[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		const voicing = at(voicings, bar);
		for (const offset of pick(rng, POP_STAB_RHYTHMS)) {
			const time = bar * 4 + offset;
			for (const midi of voicing) {
				stabs.push({
					duration: 0.35,
					kind: "tone",
					midi,
					time,
					velocity: 0.43,
					voice: "pad",
				});
			}
		}
	}
	return stabs;
}

// Triad shells in the C4–C5 piano register; the odometer below keeps
// consecutive bars (around the loop) gliding within a fourth like jazz.
function popCompBarCandidates(func: PianoFunction): number[][] {
	const pcs = FUNCTION_CHORDS[func].slice(0, 3).map((semis) => semis % 12);
	const options = pcs.map((pc) => {
		const list: number[] = [];
		for (let midi = 60; midi <= 72; midi += 1) {
			if (midi % 12 === pc) {
				list.push(midi);
			}
		}
		return list;
	});
	const combos: number[][] = [];
	for (const a of at(options, 0)) {
		for (const b of at(options, 1)) {
			for (const c of at(options, 2)) {
				combos.push([a, b, c].sort((x, y) => x - y));
			}
		}
	}
	return combos;
}

function choosePopCompVoicings(
	funcs: readonly PianoFunction[],
	rng: Rng,
): number[][] {
	const candidates = funcs.map(popCompBarCandidates);
	// Odometer over the per-bar candidate lists with the first bar fastest;
	// enumeration order feeds the random pick below, so keep it stable.
	const indices = candidates.map(() => 0);
	let bestMax = Number.POSITIVE_INFINITY;
	let bestTotal = Number.POSITIVE_INFINITY;
	const total = candidates.reduce((acc, list) => acc * list.length, 1);
	const optima: number[][][] = [];
	for (let n = 0; n < total; n += 1) {
		const voicings = candidates.map((list, index) =>
			at(list, at(indices, index)),
		);
		const { max, sum } = compVoicingCost(voicings);
		if (max < bestMax || (max === bestMax && sum < bestTotal)) {
			bestMax = max;
			bestTotal = sum;
			optima.length = 0;
		}
		if (max === bestMax && sum === bestTotal) {
			optima.push(voicings.map((voicing) => [...voicing]));
		}
		for (let index = 0; index < indices.length; index += 1) {
			const next = at(indices, index) + 1;
			if (next < at(candidates, index).length) {
				indices[index] = next;
				break;
			}
			indices[index] = 0;
		}
	}
	if (optima.length === 0) {
		throw new Error("No pop comp voicing in range");
	}
	return pick(rng, optima);
}

// Stepwise violin line: strong-beat chord tones, long tonic resolve in
// the final bar.
function popViolinLine(
	rng: Rng,
	progression: readonly PianoFunction[],
): MusicEvent[] {
	const slots: PopLeadSlot[] = [];
	for (let bar = 0; bar < 3; bar += 1) {
		for (const offset of pick(rng, POP_LEAD_SHAPES)) {
			slots.push({
				bar,
				final: false,
				offset,
				strong: offset === 0 || offset === 2,
			});
		}
	}
	slots.push({ bar: 3, final: true, offset: 0, strong: true });
	// Anchors first: every strong beat lands on the closest triad tone,
	// the final note resolves to the tonic.
	let prev: number | undefined;
	for (const slot of slots) {
		if (!slot.strong && !slot.final) {
			continue;
		}
		if (slot.final) {
			const anchor = prev;
			if (anchor === undefined) {
				throw new Error("Pop lead has no anchor before resolve");
			}
			const pool = RESOLVE_DEGREES.filter((candidate) =>
				sonatinaWithinFourth(candidate, anchor),
			);
			if (pool.length === 0) {
				throw new Error("No pop resolve without leap");
			}
			slot.note = pickClosestDegree(rng, pool, anchor);
		} else if (prev === undefined) {
			slot.note = pickStartDegree(
				rng,
				[9, 10, 11],
				triadTones(at(progression, slot.bar)),
			);
		} else {
			slot.note = nearbyChordTone(
				rng,
				prev,
				triadTones(at(progression, slot.bar)),
			);
		}
		prev = slot.note;
	}
	// Then fill the weak beats so each one steps from its predecessor
	// toward the next anchor.
	for (const [index, slot] of slots.entries()) {
		if (slot.note !== undefined) {
			continue;
		}
		const before = slots
			.slice(0, index)
			.reverse()
			.find((later) => later.note !== undefined)?.note;
		const after = slots
			.slice(index + 1)
			.find((later) => later.note !== undefined)?.note;
		if (before === undefined || after === undefined) {
			throw new Error("Pop lead weak has no surrounding anchors");
		}
		slot.note = popWeakDegree(rng, before, after);
	}
	return slots.map((slot) => {
		if (slot.note === undefined) {
			throw new Error("Unfilled pop lead slot");
		}
		return {
			duration: slot.final ? 3.5 : slot.strong ? 1.7 : 0.45,
			kind: "tone",
			midi: degreeToMidi(slot.note, ROOT_MIDI),
			time: slot.bar * 4 + slot.offset,
			velocity: slot.final ? 0.62 : slot.strong ? 0.58 : 0.5,
			voice: "lead",
		} as const;
	});
}

function popWeakDegree(rng: Rng, prev: number, next: number): number {
	if (prev === next) {
		const options = [prev - 1, prev + 1].filter(
			(candidate) => candidate >= MELODY_MIN && candidate <= MELODY_MAX,
		);
		if (options.length === 0) {
			throw new Error("Pop neighbor out of range");
		}
		return pick(rng, options);
	}
	if (Math.abs(prev - next) === 2) {
		return (prev + next) / 2;
	}
	return prev + Math.sign(next - prev);
}

interface PopLeadSlot {
	bar: number;
	final: boolean;
	note?: number;
	offset: number;
	strong: boolean;
}

const POP_LEAD_SHAPES: readonly (readonly number[])[] = [
	[0],
	[2],
	[0, 2],
	[0, 1],
	[2, 3],
];

const POP_STAB_RHYTHMS: readonly (readonly number[])[] = [
	[0.5, 2.5],
	[1.5, 2.5],
	[0.5, 1.5, 3],
];

export type PianoFunction = "I" | "IV" | "V" | "vi";

export const SEVENTH_TONES: Record<PianoFunction, readonly number[]> = {
	I: [0, 2, 4, 6],
	vi: [5, 0, 2, 4],
	IV: [3, 5, 0, 2],
	V: [4, 6, 1, 3],
};

const STOCK_HALF: readonly (readonly PianoFunction[])[] = [
	["I", "vi", "IV", "V"],
	["I", "IV", "vi", "V"],
	["vi", "vi", "IV", "V"],
];

const STOCK_AUTHENTIC: readonly (readonly PianoFunction[])[] = [
	["I", "IV", "V", "I"],
	["vi", "IV", "V", "I"],
	["I", "vi", "V", "I"],
];

const STOCK_FOUR: readonly (readonly PianoFunction[])[] = [
	...STOCK_HALF,
	...STOCK_AUTHENTIC,
];

const STOCK_TWO: readonly (readonly PianoFunction[])[] = [
	["I", "V"],
	["IV", "V"],
	["vi", "V"],
	["V", "I"],
	["IV", "I"],
	["vi", "I"],
];

const FUNCTION_ROOTS: Record<PianoFunction, number> = {
	I: 36,
	vi: 33,
	IV: 29,
	V: 31,
};

const FUNCTION_THIRDS: Record<PianoFunction, number> = {
	I: 4,
	vi: 3,
	IV: 4,
	V: 4,
};

const PERFECT_FIFTH = 7;

const MELODY_MIN = 7;
const MELODY_MAX = 14;

const WEAK_STEPS: readonly number[] = [-1, 0, 1];

const RESOLVE_DEGREES: readonly number[] = [7, 9, 14];

interface ShapeNote {
	duration: number;
	offset: number;
}

type SonatinaRole = "statement" | "motion" | "half" | "final";

function sonatinaRoleForBar(bar: number): SonatinaRole {
	if (bar === 3) {
		return "half";
	}
	if (bar === 7) {
		return "final";
	}
	if (bar === 0 || bar === 4) {
		return "statement";
	}
	return "motion";
}

// Full cells tile the 4-beat bar; breath cells sound 3 beats and rest the
// fourth. The half cadence always breathes, so it has no full variant, and
// the final breath is a fixed sustain.
const SONATINA_STATEMENT: readonly (readonly number[])[] = [
	[1, 1, 1, 1],
	[2, 1, 1],
	[1, 1, 2],
];

const SONATINA_MOTION: readonly (readonly number[])[] = [
	[1, 0.5, 0.5, 1, 1],
	[0.5, 0.5, 0.5, 0.5, 1, 1],
	[0.5, 0.5, 0.5, 0.5, 2],
	[1, 1, 0.5, 0.5, 1],
];

const SONATINA_MOTION_BREATH: readonly (readonly number[])[] = [
	[1, 0.5, 0.5, 1],
	[1, 1, 0.5, 0.5],
	[0.5, 0.5, 0.5, 0.5, 1],
];

const SONATINA_HALF: readonly (readonly number[])[] = [
	[2, 1],
	[3],
	[1.5, 0.5, 1],
];

const SONATINA_FINAL: readonly (readonly number[])[] = [
	[1, 1, 2],
	[1, 3],
	[1.5, 0.5, 2],
];

const SONATINA_FINAL_BREATH: readonly number[] = [3];

function sonatinaShapeForBar(
	bar: number,
	rng: Rng,
	breathe: boolean,
): readonly ShapeNote[] {
	let durations: readonly number[];
	switch (sonatinaRoleForBar(bar)) {
		case "statement":
			durations = pick(rng, SONATINA_STATEMENT);
			break;
		case "motion":
			durations = pick(rng, breathe ? SONATINA_MOTION_BREATH : SONATINA_MOTION);
			break;
		case "half":
			durations = pick(rng, SONATINA_HALF);
			break;
		case "final":
			durations = breathe ? SONATINA_FINAL_BREATH : pick(rng, SONATINA_FINAL);
			break;
	}
	let offset = 0;
	return durations.map((duration) => {
		const note = { duration, offset };
		offset += duration;
		return note;
	});
}

const NOCTURNE_SHAPES: readonly (readonly ShapeNote[])[] = [
	[
		{ duration: 2, offset: 0 },
		{ duration: 1, offset: 2 },
		{ duration: 1, offset: 3 },
	],
	[
		{ duration: 1, offset: 0 },
		{ duration: 1, offset: 1 },
		{ duration: 2, offset: 2 },
	],
	[
		{ duration: 1, offset: 0 },
		{ duration: 2, offset: 1 },
		{ duration: 1, offset: 3 },
	],
	[
		{ duration: 1, offset: 0 },
		{ duration: 0.5, offset: 1 },
		{ duration: 0.5, offset: 1.5 },
		{ duration: 2, offset: 2 },
	],
	[
		{ duration: 1, offset: 0 },
		{ duration: 1, offset: 1 },
		{ duration: 1, offset: 2 },
		{ duration: 0.5, offset: 3 },
		{ duration: 0.5, offset: 3.5 },
	],
	[
		{ duration: 2, offset: 0 },
		{ duration: 1, offset: 2 },
		{ duration: 0.25, offset: 3 },
		{ duration: 0.25, offset: 3.25 },
		{ duration: 0.25, offset: 3.5 },
		{ duration: 0.25, offset: 3.75 },
	],
];

export function pickPianoProgression(rng: Rng, bars: number): PianoFunction[] {
	if (bars === 2) {
		return [...pick(rng, STOCK_TWO)];
	}
	if (bars === 4) {
		return [...pick(rng, STOCK_FOUR)];
	}
	if (bars === 8) {
		return [...pick(rng, STOCK_HALF), ...pick(rng, STOCK_AUTHENTIC)];
	}
	throw new Error(`Unsupported piano loop length: ${bars} bars`);
}

export function stepPianoMelody(
	rng: Rng,
	prevDegree: number,
	func: PianoFunction,
	isStrong: boolean,
): number {
	if (isStrong) {
		return nearbyChordTone(rng, prevDegree, SEVENTH_TONES[func]);
	}
	const move = pick(rng, WEAK_STEPS);
	return Math.min(MELODY_MAX, Math.max(MELODY_MIN, prevDegree + move));
}

function triadTones(func: PianoFunction): readonly number[] {
	return SEVENTH_TONES[func].slice(0, 3);
}

function nearbyChordTone(
	rng: Rng,
	prevDegree: number,
	tones: readonly number[],
): number {
	const candidates: number[] = [];
	for (let degree = prevDegree - 5; degree <= prevDegree + 5; degree += 1) {
		if (degree < MELODY_MIN || degree > MELODY_MAX) {
			continue;
		}
		if (tones.includes(((degree % 7) + 7) % 7)) {
			candidates.push(degree);
		}
	}
	if (candidates.length === 0) {
		throw new Error("No chord tone near previous degree");
	}
	return pick(rng, candidates);
}

function pickStartDegree(
	rng: Rng,
	candidates: readonly number[],
	tones: readonly number[],
): number {
	return pick(
		rng,
		candidates.filter((degree) => tones.includes(((degree % 7) + 7) % 7)),
	);
}

function phraseArch(time: number): number {
	return 1 - Math.abs(((time % 8) - 4) / 4);
}

interface NocturneDraft {
	duration: number;
	midi: number;
	time: number;
	velocity: number;
}

// Scale tones whose lower neighbor is chromatic, so a semitone dip below
// them always resolves upward.
const GRACE_TARGETS: ReadonlySet<number> = new Set(
	SCALE.filter((pc) => !SCALE.includes((pc + 11) % 12)),
);

const GRACE_MIN_GAP = 0.5;
const GRACE_OFFSET = 0.25;
const GRACE_DURATION = 0.22;
const GRACE_VELOCITY_SCALE = 0.8;

function midiPitchClass(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function insertGraceNote(rng: Rng, drafts: NocturneDraft[]): void {
	const candidates: number[] = [];
	for (let index = 1; index < drafts.length; index += 1) {
		const target = at(drafts, index);
		const previous = at(drafts, index - 1);
		if (target.time - previous.time < GRACE_MIN_GAP) {
			continue;
		}
		if (GRACE_TARGETS.has(midiPitchClass(target.midi))) {
			candidates.push(index);
		}
	}
	if (candidates.length === 0) {
		return;
	}
	const targetIndex = pick(rng, candidates);
	const target = at(drafts, targetIndex);
	const grace: NocturneDraft = {
		duration: GRACE_DURATION,
		midi: target.midi - 1,
		time: target.time - GRACE_OFFSET,
		velocity: target.velocity * GRACE_VELOCITY_SCALE,
	};
	const previous = at(drafts, targetIndex - 1);
	if (previous.time + previous.duration > grace.time) {
		previous.duration = grace.time - previous.time;
	}
	drafts.splice(targetIndex, 0, grace);
}

export type JazzFunction = "I" | "vi" | "ii" | "V";

const JAZZ_STOCK: readonly (readonly JazzFunction[])[] = [
	["I", "vi", "ii", "V"],
	["ii", "V", "I", "vi"],
	["I", "ii", "V", "I"],
	["vi", "ii", "V", "I"],
];

export const JAZZ_ROOT_PCS: Record<JazzFunction, number> = {
	I: 0,
	vi: 9,
	ii: 2,
	V: 7,
};

// Intervals from the chord root: [root, third, fifth, seventh, ninth].
export const JAZZ_CHORD_INTERVALS: Record<JazzFunction, readonly number[]> = {
	I: [0, 4, 7, 11, 14],
	vi: [0, 3, 7, 10, 14],
	ii: [0, 3, 7, 10, 14],
	V: [0, 4, 7, 10, 14],
};

const JAZZ_BASS_TONES: Record<JazzFunction, readonly number[]> = {
	I: [4, 7, 11],
	vi: [3, 7, 10],
	ii: [3, 7, 10],
	V: [4, 7, 10],
};

export function pickJazzProgression(rng: Rng): JazzFunction[] {
	return [...pick(rng, JAZZ_STOCK)];
}

export const JAZZ_SWING = 0.1;

function isSwungEighth(offset: number): boolean {
	return Math.round(offset * 2) % 2 === 1;
}

function swingTime(bar: number, offset: number): number {
	return bar * 4 + offset + (isSwungEighth(offset) ? JAZZ_SWING : 0);
}

// Bar zero always opens with the full trio, so a jazz rest bar is 1..bars-1.
function pickJazzRestBar(rng: Rng, bars: number): number {
	return 1 + Math.floor(rng() * (bars - 1));
}

// The two upper-voice rest bars differ so no bar is ever bass-only.
function pickJazzLeadRestBar(
	rng: Rng,
	bars: number,
	compRestBar: number,
): number {
	let restBar = pickJazzRestBar(rng, bars);
	while (restBar === compRestBar) {
		restBar = pickJazzRestBar(rng, bars);
	}
	return restBar;
}

// Sounded comp bars play three or four stabs, swung and mostly off the grid.
const JAZZ_COMP_RHYTHMS: readonly (readonly number[])[] = [
	[0, 1.5, 2.5],
	[0, 0.5, 2.5, 3.5],
	[0.5, 1.5, 2.5, 3.5],
	[0.5, 2.5, 3],
	[1.5, 2.5, 3.5],
	[0, 1.5, 2.5, 3.5],
];

// Bar zero opens on the downbeat; later sounded bars may float off it.
const JAZZ_COMP_OPENING_RHYTHMS: readonly (readonly number[])[] =
	JAZZ_COMP_RHYTHMS.filter((rhythm) => at(rhythm, 0) === 0);

function jazzCompCandidates(
	pcs: readonly [number, number, number],
): number[][] {
	const options = pcs.map((pc) => {
		const list: number[] = [];
		for (let midi = 60; midi <= 77; midi += 1) {
			if (midi % 12 === pc) {
				list.push(midi);
			}
		}
		return list;
	});
	const combos: number[][] = [];
	for (const a of at(options, 0)) {
		for (const b of at(options, 1)) {
			for (const c of at(options, 2)) {
				combos.push([a, b, c].sort((x, y) => x - y));
			}
		}
	}
	return combos;
}

// V7 colors the comp with a 9th (14), a b9 (13), or the fifth.
function jazzCompColorOptions(func: JazzFunction): number[] {
	const intervals = JAZZ_CHORD_INTERVALS[func];
	if (func === "V") {
		return [at(intervals, 4), 13, at(intervals, 2)];
	}
	return [at(intervals, 4), at(intervals, 2)];
}

function jazzCompBarCandidates(func: JazzFunction): number[][] {
	const rootPc = JAZZ_ROOT_PCS[func];
	const intervals = JAZZ_CHORD_INTERVALS[func];
	const third = (rootPc + at(intervals, 1)) % 12;
	const seventh = (rootPc + at(intervals, 3)) % 12;
	return jazzCompColorOptions(func).flatMap((colorInterval) =>
		jazzCompCandidates([third, seventh, (rootPc + colorInterval) % 12]),
	);
}

// Voice-leading cost around the loop: worst single-voice move first,
// then total movement. Lower is smoother.
function compVoicingCost(voicings: readonly (readonly number[])[]): {
	max: number;
	sum: number;
} {
	let max = 0;
	let sum = 0;
	for (let index = 0; index < voicings.length; index += 1) {
		const current = at(voicings, index);
		const next = at(voicings, (index + 1) % voicings.length);
		for (const [voice, midi] of current.entries()) {
			const distance = Math.abs(midi - at(next, voice));
			max = Math.max(max, distance);
			sum += distance;
		}
	}
	return { max, sum };
}

function chooseJazzCompVoicings(
	funcs: readonly JazzFunction[],
	rng: Rng,
): number[][] {
	const candidates = funcs.map(jazzCompBarCandidates);
	// Odometer over the per-bar candidate lists with the first bar fastest;
	// enumeration order feeds the random pick below, so keep it stable.
	const indices = candidates.map(() => 0);
	let bestMax = Number.POSITIVE_INFINITY;
	let bestTotal = Number.POSITIVE_INFINITY;
	const total = candidates.reduce((acc, list) => acc * list.length, 1);
	const optima: number[][][] = [];
	for (let n = 0; n < total; n += 1) {
		const voicings = candidates.map((list, index) =>
			at(list, at(indices, index)),
		);
		const { max, sum } = compVoicingCost(voicings);
		if (max < bestMax || (max === bestMax && sum < bestTotal)) {
			bestMax = max;
			bestTotal = sum;
			optima.length = 0;
		}
		if (max === bestMax && sum === bestTotal) {
			optima.push(voicings.map((voicing) => [...voicing]));
		}
		for (let index = 0; index < indices.length; index += 1) {
			const next = at(indices, index) + 1;
			if (next < at(candidates, index).length) {
				indices[index] = next;
				break;
			}
			indices[index] = 0;
		}
	}
	if (optima.length === 0) {
		throw new Error("No jazz comp voicing in range");
	}
	return pick(rng, optima);
}

function compJazzVoicings(
	rng: Rng,
	progression: readonly JazzFunction[],
): { events: MusicEvent[]; restBar: number } {
	const sounded: {
		bar: number;
		func: JazzFunction;
		rhythm: readonly number[];
	}[] = [];
	const restBar = pickJazzRestBar(rng, progression.length);
	for (let bar = 0; bar < progression.length; bar += 1) {
		if (bar === restBar) {
			continue;
		}
		const func = at(progression, bar);
		const options = bar === 0 ? JAZZ_COMP_OPENING_RHYTHMS : JAZZ_COMP_RHYTHMS;
		sounded.push({
			bar,
			func,
			rhythm: pick(rng, options),
		});
	}
	const voicings = chooseJazzCompVoicings(
		sounded.map((entry) => entry.func),
		rng,
	);
	const events: MusicEvent[] = [];
	for (const [index, entry] of sounded.entries()) {
		const voicing = at(voicings, index);
		for (const offset of entry.rhythm) {
			const time = swingTime(entry.bar, offset);
			for (const midi of voicing) {
				events.push({
					duration: 0.7,
					kind: "tone",
					midi,
					time,
					velocity: 0.52,
					voice: "lead",
				});
			}
		}
	}
	return { events, restBar };
}

const JAZZ_LEAD_LO = 72;
const JAZZ_LEAD_HI = 84;

// Sounded trumpet bars play two or three notes; bar zero starts on the
// downbeat so the horn is present from the first beat of the loop.
const JAZZ_LEAD_SHAPES: readonly (readonly ShapeNote[])[] = [
	[
		{ duration: 1.5, offset: 0 },
		{ duration: 0.5, offset: 2.5 },
	],
	[
		{ duration: 1, offset: 0.5 },
		{ duration: 0.5, offset: 3 },
	],
	[
		{ duration: 0.5, offset: 0 },
		{ duration: 2, offset: 1.5 },
	],
	[{ duration: 1.5, offset: 2.5 }],
	[
		{ duration: 1, offset: 0 },
		{ duration: 0.5, offset: 1 },
		{ duration: 1, offset: 2.5 },
	],
	[
		{ duration: 0.5, offset: 0 },
		{ duration: 0.5, offset: 1.5 },
		{ duration: 1, offset: 2 },
	],
	[
		{ duration: 1, offset: 0.5 },
		{ duration: 0.5, offset: 1.5 },
		{ duration: 1, offset: 2.5 },
	],
];

const JAZZ_LEAD_OPENING_SHAPES: readonly (readonly ShapeNote[])[] =
	JAZZ_LEAD_SHAPES.filter((shape) => at(shape, 0).offset === 0);

const JAZZ_BLUE_PCS: readonly number[] = [3, 6];

// The lead hears root, third, seventh, and ninth; V7 sometimes hears a b9.
function jazzLeadTonePcs(func: JazzFunction, rng: Rng): number[] {
	const intervals = JAZZ_CHORD_INTERVALS[func];
	const rootPc = JAZZ_ROOT_PCS[func];
	const ninth = func === "V" && rng() < 0.25 ? 13 : at(intervals, 4);
	return [0, at(intervals, 1), at(intervals, 3), ninth].map(
		(interval) => (rootPc + interval) % 12,
	);
}

function nearbyJazzLeadTone(
	rng: Rng,
	prev: number,
	func: JazzFunction,
): number {
	const pcs = new Set(jazzLeadTonePcs(func, rng));
	const tied: number[] = [];
	let best = Number.POSITIVE_INFINITY;
	for (let midi = JAZZ_LEAD_LO; midi <= JAZZ_LEAD_HI; midi += 1) {
		if (!pcs.has(midi % 12)) {
			continue;
		}
		const distance = Math.abs(midi - prev);
		if (distance < best) {
			best = distance;
			tied.length = 0;
			tied.push(midi);
		} else if (distance === best) {
			tied.push(midi);
		}
	}
	if (tied.length === 0) {
		throw new Error("No jazz lead tone in range");
	}
	return pick(rng, tied);
}

function nearestJazzBlue(prev: number): number {
	let best = JAZZ_LEAD_LO;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let midi = JAZZ_LEAD_LO; midi <= JAZZ_LEAD_HI; midi += 1) {
		if (!JAZZ_BLUE_PCS.includes(midi % 12)) {
			continue;
		}
		const distance = Math.abs(midi - prev);
		if (distance < bestDistance) {
			best = midi;
			bestDistance = distance;
		}
	}
	return best;
}

function stepJazzLead(prev: number, target: number, rng: Rng): number {
	let next: number;
	if (prev < target) {
		next = prev + 1;
	} else if (prev > target) {
		next = prev - 1;
	} else {
		next = prev + (rng() < 0.5 ? -1 : 1);
	}
	if (next < JAZZ_LEAD_LO || next > JAZZ_LEAD_HI) {
		next = prev < target || next > JAZZ_LEAD_HI ? prev - 1 : prev + 1;
	}
	return next;
}

interface JazzLeadSlot {
	bar: number;
	duration: number;
	final: boolean;
	func: JazzFunction;
	note?: number;
	offset: number;
	strong: boolean;
}

function resolveJazzWeakNote(rng: Rng, prev: number, next: number): number {
	const draw = rng();
	const enclosure = next - 1 >= JAZZ_LEAD_LO ? next - 1 : next + 1;
	if (draw < 0.25) {
		return enclosure;
	}
	if (draw < 0.4) {
		const blue = nearestJazzBlue(prev);
		return Math.abs(blue - next) <= 2 ? blue : stepJazzLead(prev, next, rng);
	}
	return stepJazzLead(prev, next, rng);
}

function leadJazzTrumpet(
	rng: Rng,
	progression: readonly JazzFunction[],
	compRestBar: number,
): MusicEvent[] {
	const slots: JazzLeadSlot[] = [];
	const restBar = pickJazzLeadRestBar(rng, progression.length, compRestBar);
	for (let bar = 0; bar < progression.length; bar += 1) {
		if (bar === restBar) {
			continue;
		}
		const options = bar === 0 ? JAZZ_LEAD_OPENING_SHAPES : JAZZ_LEAD_SHAPES;
		for (const note of pick(rng, options)) {
			slots.push({
				bar,
				duration: note.duration,
				final: false,
				func: at(progression, bar),
				offset: note.offset,
				strong: note.offset === 0 || note.offset === 2,
			});
		}
	}
	if (slots.length === 0) {
		return [];
	}
	at(slots, slots.length - 1).final = true;
	// Anchors first: strong beats and the final note land on chord tones.
	let prev = 78;
	for (const slot of slots) {
		if (slot.strong || slot.final) {
			slot.note = nearbyJazzLeadTone(rng, prev, slot.func);
			prev = slot.note;
		}
	}
	// Then fill the weak beats so each one steps toward the next anchor.
	prev = 78;
	for (const [index, slot] of slots.entries()) {
		if (slot.note !== undefined) {
			prev = slot.note;
			continue;
		}
		const next = slots
			.slice(index + 1)
			.find((later) => later.note !== undefined)?.note;
		if (next === undefined) {
			throw new Error("Jazz lead has no resolution target");
		}
		slot.note = resolveJazzWeakNote(rng, prev, next);
		prev = slot.note;
	}
	return slots.map((slot) => {
		if (slot.note === undefined) {
			throw new Error("Unfilled jazz lead slot");
		}
		return {
			duration: slot.final ? Math.max(slot.duration, 1.5) : slot.duration,
			kind: "tone",
			midi: slot.note,
			time: swingTime(slot.bar, slot.offset),
			velocity: 0.58,
			voice: "trumpet",
		} as const;
	});
}

function pickJazzDownbeats(progression: readonly JazzFunction[]): number[] {
	const downbeats: number[] = [];
	for (const func of progression) {
		const pc = JAZZ_ROOT_PCS[func];
		let best: number | undefined;
		for (let midi = 29; midi <= 48; midi += 1) {
			if (((midi % 12) + 12) % 12 !== pc) {
				continue;
			}
			const prev = downbeats[downbeats.length - 1];
			const anchor = prev ?? 36;
			if (
				best === undefined ||
				Math.abs(midi - anchor) < Math.abs(best - anchor)
			) {
				best = midi;
			}
		}
		if (best === undefined) {
			throw new Error("No bass octave in range for jazz root");
		}
		downbeats.push(best);
	}
	return downbeats;
}

function jazzChordToneNear(rootMidi: number, interval: number): number {
	const raw = rootMidi + interval;
	let best = raw;
	let bestDistance = Math.abs(raw - rootMidi);
	for (const candidate of [raw - 12, raw + 12]) {
		if (candidate < 29 || candidate > 48) {
			continue;
		}
		const distance = Math.abs(candidate - rootMidi);
		if (distance < bestDistance) {
			best = candidate;
			bestDistance = distance;
		}
	}
	return best;
}

function pickJazzApproach(rng: Rng, target: number): number {
	const direction = rng() < 0.5 ? -1 : 1;
	const offset = rng() < 0.5 ? 1 : 2;
	return target + direction * offset;
}

function walkJazzBass(
	rng: Rng,
	progression: readonly JazzFunction[],
): MusicEvent[] {
	const events: MusicEvent[] = [];
	const downbeats = pickJazzDownbeats(progression);
	for (let bar = 0; bar < progression.length; bar += 1) {
		const func = at(progression, bar);
		const root = at(downbeats, bar);
		const nextRoot = at(downbeats, (bar + 1) % downbeats.length);
		const second = jazzChordToneNear(root, pick(rng, JAZZ_BASS_TONES[func]));
		const third = pickJazzApproach(rng, nextRoot);
		const first =
			rng() < 0.5
				? pickJazzApproach(rng, second)
				: jazzChordToneNear(root, pick(rng, JAZZ_BASS_TONES[func]));
		const beats = [root, first, second, third];
		for (const [beat, midi] of beats.entries()) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi,
				time: bar * 4 + beat,
				velocity: 0.6,
				voice: "bass",
			});
		}
	}
	return events;
}

export function mulberry32(seed: number): Rng {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function pick<T>(rng: Rng, items: readonly T[]): T {
	return at(items, Math.floor(rng() * items.length));
}

function at<T>(items: readonly T[], index: number): T {
	if (items.length === 0) {
		throw new Error("Cannot index an empty list");
	}
	const item = items[((index % items.length) + items.length) % items.length];
	if (item === undefined) {
		throw new Error(`Index out of range: ${index}`);
	}
	return item;
}

function degreeToMidi(
	degree: number,
	base: number,
	scale: readonly number[] = SCALE,
): number {
	const octave = Math.floor(degree / scale.length);
	return base + octave * 12 + at(scale, degree);
}
