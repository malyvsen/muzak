import type { GenreId } from "./genres";

export type Rng = () => number;

// "lead" is the upper keyboard line in every genre: the piano lines, the
// jazz comp chords, ambient pings, techno stabs. "trumpet" never leaves a
// pattern; the jazz voice derives it from the comp via trumpetDoubling.
export type Voice = "bass" | "lead" | "pad" | "trumpet";

export type MusicEvent =
	| {
			duration: number;
			kind: "tone";
			midi: number;
			time: number;
			velocity: number;
			voice: Voice;
	  }
	| { kind: "hat" | "kick"; time: number };

export const SCALE: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export type PianoFunction = "I" | "IV" | "V" | "vi";

const PIANO_STOCK_4_V: readonly (readonly PianoFunction[])[] = [
	["I", "vi", "IV", "V"],
	["I", "IV", "vi", "V"],
	["vi", "vi", "IV", "V"],
];

const PIANO_STOCK_4_I: readonly (readonly PianoFunction[])[] = [
	["I", "IV", "V", "I"],
	["vi", "IV", "V", "I"],
	["I", "vi", "V", "I"],
];

const PIANO_STOCK_4: readonly (readonly PianoFunction[])[] = [
	...PIANO_STOCK_4_V,
	...PIANO_STOCK_4_I,
];

const PIANO_STOCK_2: readonly (readonly PianoFunction[])[] = [
	["I", "V"],
	["IV", "V"],
	["vi", "V"],
	["V", "I"],
	["IV", "I"],
	["vi", "I"],
];

const PIANO_CHORD_TONES: Record<PianoFunction, readonly number[]> = {
	I: [0, 2, 4, 6],
	vi: [5, 0, 2, 4],
	IV: [3, 5, 0, 2],
	V: [4, 6, 1, 3],
};

const PIANO_TRIAD_TONES: Record<PianoFunction, readonly number[]> = {
	I: [0, 2, 4],
	vi: [5, 0, 2],
	IV: [3, 5, 0],
	V: [4, 6, 1],
};

const FUNCTION_TO_CHORD_INDEX: Record<PianoFunction, number> = {
	I: 0,
	vi: 1,
	IV: 2,
	V: 3,
};

function pianoBassRoot(func: PianoFunction): number {
	return at(BASS_ROOTS, FUNCTION_TO_CHORD_INDEX[func] ?? 0);
}

function pianoThirdInterval(func: PianoFunction): number {
	const semis = at(CHORDS, FUNCTION_TO_CHORD_INDEX[func] ?? 0);
	return at(semis, 1) - at(semis, 0);
}

function pianoFifthInterval(func: PianoFunction): number {
	const semis = at(CHORDS, FUNCTION_TO_CHORD_INDEX[func] ?? 0);
	return at(semis, 2) - at(semis, 0);
}

const PIANO_MELODY_MIN = 7;
const PIANO_MELODY_MAX = 14;

const MELODY_WEAK_MOVES: readonly number[] = [-1, 0, 1];

export function pickPianoProgression(rng: Rng, bars: number): PianoFunction[] {
	if (bars === 2) {
		return [...pick(rng, PIANO_STOCK_2)];
	}
	if (bars === 4) {
		return [...pick(rng, PIANO_STOCK_4)];
	}
	if (bars === 8) {
		return [...pick(rng, PIANO_STOCK_4_V), ...pick(rng, PIANO_STOCK_4_I)];
	}
	throw new Error(`Unsupported piano loop length: ${bars} bars`);
}

export function stepPianoMelody(
	rng: Rng,
	prevDegree: number,
	func: PianoFunction,
	isStrong: boolean,
): number {
	const tones = PIANO_CHORD_TONES[func];
	if (isStrong) {
		const candidates: number[] = [];
		for (let degree = prevDegree - 5; degree <= prevDegree + 5; degree += 1) {
			if (degree < PIANO_MELODY_MIN || degree > PIANO_MELODY_MAX) {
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
	const move = pick(rng, MELODY_WEAK_MOVES);
	return Math.min(
		PIANO_MELODY_MAX,
		Math.max(PIANO_MELODY_MIN, prevDegree + move),
	);
}

export const LOOP_BEATS: Record<GenreId, number> = {
	ambient: 16,
	invention: 16,
	jazz: 8,
	nocturne: 16,
	sonatina: 32,
	techno: 4,
};

export function patternForGenre(id: GenreId): (rng: Rng) => MusicEvent[] {
	switch (id) {
		case "invention":
			return inventionPattern;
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
		default: {
			const exhaustive: never = id;
			throw new Error(`Unknown genre: ${String(exhaustive)}`);
		}
	}
}

export function inventionPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickPianoProgression(rng, 4);
	const ascending = rng() < 0.5;
	const offsets = ascending
		? [0, 1, 2, 3, 2, 1, 0, -1]
		: [0, -1, -2, -3, -2, -1, 0, 1];
	for (let bar = 0; bar < 4; bar += 1) {
		const func = at(progression, bar);
		const tones = PIANO_CHORD_TONES[func];
		const leadChoices = [10, 11].filter((degree) =>
			tones.includes(((degree % 7) + 7) % 7),
		);
		const bassChoices = [3, 4].filter((degree) =>
			tones.includes(((degree % 7) + 7) % 7),
		);
		const leadStart = pick(
			rng,
			leadChoices.length > 0 ? leadChoices : [10, 11],
		);
		const bassStart = pick(rng, bassChoices.length > 0 ? bassChoices : [3, 4]);
		for (let step = 0; step < 8; step += 1) {
			const offset = at(offsets, step);
			const time = bar * 4 + step * 0.5;
			events.push({
				duration: 0.45,
				kind: "tone",
				midi: degreeToMidi(leadStart + offset, ROOT_MIDI),
				time,
				velocity: step === 0 ? 0.68 : 0.55,
				voice: "lead",
			});
			events.push({
				duration: 0.4,
				kind: "tone",
				midi: degreeToMidi(bassStart - offset, ROOT_MIDI - 12),
				time,
				velocity: step === 0 ? 0.6 : 0.5,
				voice: "bass",
			});
		}
	}
	return events;
}

export function sonatinaPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickPianoProgression(rng, 8);
	const firstTriad = PIANO_TRIAD_TONES[at(progression, 0)] ?? [];
	const firstChoices = [9, 10, 11].filter((candidate) =>
		firstTriad.includes(((candidate % 7) + 7) % 7),
	);
	let degree = pick(rng, firstChoices.length > 0 ? firstChoices : [9, 10, 11]);
	for (let bar = 0; bar < 8; bar += 1) {
		const func = at(progression, bar);
		const root = pianoBassRoot(func);
		const third = root + pianoThirdInterval(func);
		const fifth = root + pianoFifthInterval(func);
		const alberti = [root, fifth, third, fifth, root, fifth, third, fifth];
		const middleBar = bar % 4 === 1 || bar % 4 === 2;
		for (let step = 0; step < 8; step += 1) {
			events.push({
				duration: 0.4,
				kind: "tone",
				midi: at(alberti, step),
				time: bar * 4 + step * 0.5,
				velocity: 0.5 + (middleBar ? 0.08 : 0) + (step === 0 ? 0.1 : 0),
				voice: "bass",
			});
		}
		const shapes: readonly (readonly { duration: number; offset: number }[])[] =
			[
				[
					{ duration: 1, offset: 0 },
					{ duration: 1, offset: 1 },
					{ duration: 1, offset: 2 },
					{ duration: 1, offset: 3 },
				],
				[
					{ duration: 2, offset: 0 },
					{ duration: 2, offset: 2 },
				],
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
			];
		const shape = pick(rng, shapes);
		const isFinalBar = bar === 7;
		for (const note of shape) {
			const isStrong = note.offset === 0 || note.offset === 2;
			const isFinalNote = isFinalBar && note.offset === at(shape, -1).offset;
			if (isFinalNote) {
				const resolves = [7, 9, 14].filter(
					(candidate) => candidate >= 7 && candidate <= 14,
				);
				degree = pick(rng, resolves);
			} else if (isStrong) {
				const triad = PIANO_TRIAD_TONES[func] ?? [];
				const candidates: number[] = [];
				for (
					let candidate = degree - 5;
					candidate <= degree + 5;
					candidate += 1
				) {
					if (candidate < 7 || candidate > 14) {
						continue;
					}
					if (triad.includes(((candidate % 7) + 7) % 7)) {
						candidates.push(candidate);
					}
				}
				degree = pick(rng, candidates.length > 0 ? candidates : [degree]);
			} else {
				degree = stepPianoMelody(rng, degree, func, false);
			}
			events.push({
				duration: note.duration * 0.9,
				kind: "tone",
				midi: degreeToMidi(degree, ROOT_MIDI),
				time: bar * 4 + note.offset,
				velocity:
					0.55 + (middleBar ? 0.07 : 0) + (note.offset === 0 ? 0.08 : 0),
				voice: "lead",
			});
		}
	}
	return events;
}

export function nocturnePattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const progression = pickPianoProgression(rng, 4);
	for (let bar = 0; bar < 4; bar += 1) {
		const func = at(progression, bar);
		const root = pianoBassRoot(func);
		const fifth = root + pianoFifthInterval(func);
		const tenth = root + pianoThirdInterval(func) + 12;
		const chordTones = [root, fifth, tenth];
		for (let beat = 0; beat < 4; beat += 1) {
			for (let sub = 0; sub < 3; sub += 1) {
				const time = bar * 4 + beat + sub / 3;
				const half = time >= 8 ? 1 : 0;
				const inHalf = time - half * 8;
				const arch = 1 - Math.abs(inHalf - 4) / 4;
				events.push({
					duration: 1.5,
					kind: "tone",
					midi: at(chordTones, sub),
					time,
					velocity: 0.3 + 0.12 * arch + (sub === 0 ? 0.04 : 0),
					voice: "bass",
				});
			}
		}
	}
	interface Draft {
		bar: number;
		duration: number;
		func: PianoFunction;
		isStrong: boolean;
		midi: number;
		time: number;
		velocity: number;
	}
	const drafts: Draft[] = [];
	const firstTriad = PIANO_TRIAD_TONES[at(progression, 0)] ?? [];
	const firstChoices = [10, 11, 12].filter((candidate) =>
		firstTriad.includes(((candidate % 7) + 7) % 7),
	);
	let degree = pick(rng, firstChoices.length > 0 ? firstChoices : [10, 11, 12]);
	const shapes: readonly (readonly { duration: number; offset: number }[])[] = [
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
	];
	for (let bar = 0; bar < 4; bar += 1) {
		const func = at(progression, bar);
		const shape = pick(rng, shapes);
		const isFinalBar = bar === 3;
		for (let index = 0; index < shape.length; index += 1) {
			const note = at(shape, index);
			const isStrong = note.offset === 0 || note.offset === 2;
			const isLastOverall = isFinalBar && index === shape.length - 1;
			let duration = note.duration * 0.95;
			if (isLastOverall) {
				degree = pick(rng, [7, 9, 14]);
				duration = 3;
			} else if (isStrong) {
				const triad = PIANO_TRIAD_TONES[func] ?? [];
				const candidates: number[] = [];
				for (
					let candidate = degree - 5;
					candidate <= degree + 5;
					candidate += 1
				) {
					if (candidate < 7 || candidate > 14) {
						continue;
					}
					if (triad.includes(((candidate % 7) + 7) % 7)) {
						candidates.push(candidate);
					}
				}
				degree = pick(rng, candidates.length > 0 ? candidates : [degree]);
			} else {
				degree = stepPianoMelody(rng, degree, func, false);
			}
			const time = bar * 4 + note.offset;
			const half = time >= 8 ? 1 : 0;
			const inHalf = time - half * 8;
			const arch = 1 - Math.abs(inHalf - 4) / 4;
			drafts.push({
				bar,
				duration,
				func,
				isStrong,
				midi: degreeToMidi(degree, ROOT_MIDI),
				time,
				velocity: 0.45 + 0.2 * arch,
			});
		}
	}
	const suitable = new Set([2, 4, 7, 9, 11]);
	const candidates: number[] = [];
	for (let index = 0; index < drafts.length - 1; index += 1) {
		const current = at(drafts, index);
		const next = at(drafts, index + 1);
		const weak = current.time % 4 === 1 || current.time % 4 === 3;
		if (!weak || current.isStrong) {
			continue;
		}
		if (suitable.has(((next.midi % 12) + 12) % 12)) {
			candidates.push(index);
		}
	}
	let ornamentIndex: number | undefined;
	if (candidates.length > 0) {
		ornamentIndex = pick(rng, candidates);
	} else {
		const fallback = drafts.findIndex(
			(draft, index) =>
				index < drafts.length - 1 &&
				!draft.isStrong &&
				(draft.time % 4 === 1 || draft.time % 4 === 3),
		);
		if (fallback >= 0) {
			const next = at(drafts, fallback + 1);
			const triad = PIANO_TRIAD_TONES[next.func] ?? [];
			const triadPcs = new Set(
				triad.map((step) => SCALE[((step % 7) + 7) % 7]),
			);
			const valid: number[] = [];
			for (let midi = 72; midi <= 84; midi += 1) {
				const pc = ((midi % 12) + 12) % 12;
				if (triadPcs.has(pc) && suitable.has(pc)) {
					valid.push(midi);
				}
			}
			valid.sort((a, b) => Math.abs(a - next.midi) - Math.abs(b - next.midi));
			const chosen = valid[0];
			if (chosen !== undefined) {
				next.midi = chosen;
				ornamentIndex = fallback;
			}
		}
	}
	if (ornamentIndex !== undefined) {
		const target = at(drafts, ornamentIndex + 1);
		at(drafts, ornamentIndex).midi = target.midi - 1;
	}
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

export function jazzPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	const start = Math.floor(rng() * CHORDS.length);
	for (let bar = 0; bar < 2; bar += 1) {
		const chord = at(CHORDS, start + bar);
		const root = at(BASS_ROOTS, start + bar);
		for (const [beat, lift] of [0, 7, 12, 7].entries()) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: root + lift,
				time: bar * 4 + beat,
				velocity: 0.6,
				voice: "bass",
			});
		}
		for (let beat = 0; beat < 4; beat += 1) {
			if (rng() < 0.4) {
				for (const semis of chord) {
					events.push({
						duration: 0.35,
						kind: "tone",
						midi: ROOT_MIDI + 12 + semis,
						time: bar * 4 + beat + 0.5,
						velocity: 0.45,
						voice: "lead",
					});
				}
			}
		}
	}
	return events;
}

export function playbackEvents(
	id: GenreId,
	pattern: MusicEvent[],
): MusicEvent[] {
	return id === "jazz" ? [...pattern, ...trumpetDoubling(pattern)] : pattern;
}

export function trumpetDoubling(events: MusicEvent[]): MusicEvent[] {
	const tops = new Map<
		number,
		{ duration: number; midi: number; time: number; velocity: number }
	>();
	for (const event of events) {
		if (event.kind !== "tone" || event.voice !== "lead") {
			continue;
		}
		const top = tops.get(event.time);
		if (top === undefined || event.midi > top.midi) {
			tops.set(event.time, {
				duration: event.duration,
				midi: event.midi,
				time: event.time,
				velocity: event.velocity,
			});
		}
	}
	return [...tops.values()].map((top) => ({
		duration: top.duration,
		kind: "tone",
		midi: top.midi - 12,
		time: top.time,
		// Sit under the piano instead of covering it.
		velocity: Math.min(1, top.velocity * 0.9),
		voice: "trumpet",
	}));
}

export function ambientPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	for (let pad = 0; pad < 4; pad += 1) {
		const chord = pick(rng, CHORDS);
		for (const semis of chord) {
			events.push({
				duration: 3.8,
				kind: "tone",
				midi: ROOT_MIDI + 12 + semis,
				time: pad * 4,
				velocity: 0.3,
				voice: "pad",
			});
		}
	}
	let degree = 7 + Math.floor(rng() * 7);
	const pings = 2 + Math.floor(rng() * 2);
	for (let i = 0; i < pings; i += 1) {
		degree += pick(rng, MEANDER);
		events.push({
			duration: 2,
			kind: "tone",
			midi: degreeToMidi(degree, ROOT_MIDI + 24),
			time: Math.floor(rng() * 16),
			velocity: 0.25,
			voice: "lead",
		});
	}
	return events;
}

export function technoPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({ kind: "kick", time: beat });
		events.push({ kind: "hat", time: beat + 0.5 });
	}
	for (let step = 0; step < 16; step += 1) {
		const holdsRoot = step % 4 === 0 || rng() >= 0.25;
		const lift = holdsRoot ? 0 : pick(rng, OCTAVE_LIFTS);
		events.push({
			duration: 0.22,
			kind: "tone",
			midi: TECHNO_ROOT + lift,
			time: step * 0.25,
			velocity: step % 4 === 0 ? 0.7 : 0.45,
			voice: "bass",
		});
	}
	let degree = 5 + Math.floor(rng() * 3);
	const first = Math.floor(rng() * 16);
	const second = (first + 5 + Math.floor(rng() * 6)) % 16;
	for (const step of [first, second]) {
		degree += pick(rng, MEANDER);
		events.push({
			duration: 0.2,
			kind: "tone",
			midi: degreeToMidi(degree, ROOT_MIDI + 12),
			time: step * 0.25,
			velocity: 0.5,
			voice: "lead",
		});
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

const ROOT_MIDI = 60;

const CHORDS: readonly (readonly number[])[] = [
	[0, 4, 7, 11],
	[9, 12, 16, 19],
	[5, 9, 12, 16],
	[7, 11, 14, 17],
];

const BASS_ROOTS: readonly number[] = [36, 33, 29, 31];

const MEANDER: readonly number[] = [-2, -1, 1, 2];

const OCTAVE_LIFTS: readonly number[] = [7, 12];

const TECHNO_ROOT = 33;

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

function degreeToMidi(degree: number, base: number): number {
	const octave = Math.floor(degree / SCALE.length);
	return base + octave * 12 + at(SCALE, degree);
}
