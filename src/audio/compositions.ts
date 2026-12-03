import { type GenreId, genreById } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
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
// in: sonatina, nocturne, jazz, and techno compose fresh pieces, the rest
// return one frozen piece per genre.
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

function ambientComposition(): Composition {
	const events: MusicEvent[] = [];
	events.push({
		duration: 16,
		kind: "tone",
		midi: 36,
		time: 0,
		velocity: 0.2,
		voice: "pad",
	});
	const bars: { time: number; chord: readonly number[]; velocity: number }[] = [
		{ chord: [72, 76, 79, 83], time: 0, velocity: 0.3 },
		{ chord: [72, 76, 79, 83], time: 4, velocity: 0.32 },
		{ chord: [69, 72, 76, 79], time: 8, velocity: 0.34 },
		{ chord: [67, 71, 74, 79], time: 12, velocity: 0.36 },
	];
	for (const bar of bars) {
		for (const midi of bar.chord) {
			events.push({
				duration: 6,
				kind: "tone",
				midi,
				time: bar.time,
				velocity: bar.velocity,
				voice: "pad",
			});
		}
	}
	const pings: {
		duration: number;
		midi: number;
		time: number;
		velocity: number;
	}[] = [
		{ duration: 2, midi: 88, time: 2, velocity: 0.25 },
		{ duration: 3, midi: 91, time: 10, velocity: 0.3 },
	];
	for (const ping of pings) {
		events.push({
			duration: ping.duration,
			kind: "tone",
			midi: ping.midi,
			time: ping.time,
			velocity: ping.velocity,
			voice: "lead",
		});
	}
	return { beats: 16, events, tempo: genreById("ambient").bpm };
}

function popComposition(): Composition {
	const events: MusicEvent[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		events.push({
			kind: "kick",
			time: bar * 4,
			velocity: 0.7,
		});
		events.push({
			kind: "kick",
			time: bar * 4 + 2,
			velocity: 0.6,
		});
		events.push({ kind: "clap", time: bar * 4 + 1, velocity: 0.5 });
		events.push({ kind: "clap", time: bar * 4 + 3, velocity: 0.5 });
	}
	for (let beat = 0; beat < 16; beat += 1) {
		events.push({
			kind: "hat",
			time: beat + 0.5,
			velocity: beat % 2 === 1 ? 0.45 : 0.35,
		});
	}
	const bassRoots = [48, 45, 41, 43];
	for (const [bar, root] of bassRoots.entries()) {
		const line = [
			root,
			root + 7,
			root + 12,
			root + 7,
			root,
			root + 7,
			root + 12,
			root + 7,
		];
		for (const [step, midi] of line.entries()) {
			events.push({
				duration: 0.35,
				kind: "tone",
				midi,
				time: bar * 4 + step * 0.5,
				velocity: step === 0 ? 0.62 : 0.48,
				voice: "bass",
			});
		}
	}
	const voicings: readonly (readonly number[])[] = [
		[60, 64, 67],
		[60, 64, 67],
		[60, 65, 69],
		[60, 64, 67],
	];
	for (const [bar, voicing] of voicings.entries()) {
		for (const offset of [0.5, 2.5]) {
			const time = bar * 4 + offset;
			for (const midi of voicing) {
				events.push({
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
	const lead: {
		duration: number;
		midi: number;
		time: number;
		velocity: number;
	}[] = [
		{ duration: 1.7, midi: 72, time: 0, velocity: 0.58 },
		{ duration: 1.7, midi: 74, time: 4, velocity: 0.58 },
		{ duration: 1.7, midi: 76, time: 8, velocity: 0.58 },
		{ duration: 3.5, midi: 72, time: 12, velocity: 0.62 },
	];
	for (const note of lead) {
		events.push({
			duration: note.duration,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: note.velocity,
			voice: "lead",
		});
	}
	return { beats: 16, events, tempo: genreById("pop").bpm };
}
