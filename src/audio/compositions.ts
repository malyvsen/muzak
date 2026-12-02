import { type GenreId, genreById } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
import { composePopPiece } from "./popComposer";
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
// in: sonatina, nocturne, jazz, techno, and pop compose fresh pieces, the
// rest return one frozen piece per genre.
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

// Each call writes a fresh whole song (key, tempo, form, harmony); the
// engine chains them so pop plays as audible back-to-back songs.
let popSeed = Math.floor(Math.random() * 2 ** 31);

function popComposition(): Composition {
	const piece = composePopPiece(popSeed);
	popSeed = (popSeed + 1) >>> 0;
	return piece;
}
