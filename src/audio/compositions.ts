import { composeAmbientPiece } from "./ambient/compose";
import type { GenreId } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
import { composePopPiece } from "./pop/compose";
import { createSeededRandom, randomSeed } from "./random";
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
// in: every genre composes fresh pieces, never a frozen loop.
const COMPOSITIONS: Record<GenreId, () => Composition> = {
	ambient: () => composeAmbientPiece(createSeededRandom(randomSeed())),
	jazz: () => composeJazz(),
	nocturne: () => composeNocturne(),
	pop: () => composePopPiece(Math.floor(Math.random() * 2 ** 31)),
	sonatina: () => composeSonatina(SONATINA_DEFAULT_SEED),
	techno: () => composeTechno(),
};

export function compositionForGenre(id: GenreId): Composition {
	return COMPOSITIONS[id]();
}
