import type { GenreId } from "./genres";

export type Rng = () => number;

// "lead" is the upper keyboard line in every genre: the classical melody, the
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

export const LOOP_BEATS: Record<GenreId, number> = {
	ambient: 16,
	classical: 8,
	jazz: 8,
	techno: 4,
};

export function patternForGenre(id: GenreId): (rng: Rng) => MusicEvent[] {
	switch (id) {
		case "classical":
			return classicalPattern;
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

export function classicalPattern(rng: Rng): MusicEvent[] {
	const events: MusicEvent[] = [];
	for (let bar = 0; bar < 2; bar += 1) {
		const chord = pick(rng, CHORDS);
		const climb = [...chord, at(chord, -1) + 12];
		const order = [0, 1, 2, 3, 4, 3, 2, 1];
		for (const [step, index] of order.entries()) {
			events.push({
				duration: 0.45,
				kind: "tone",
				midi: ROOT_MIDI + at(climb, index),
				time: bar * 4 + step * 0.5,
				velocity: step % 2 === 0 ? 0.62 : 0.5,
				voice: "lead",
			});
		}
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
