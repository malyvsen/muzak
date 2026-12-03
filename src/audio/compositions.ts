import { composeAmbientPiece } from "./ambient/compose";
import type { GenreId } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
import { composePopPiece } from "./pop/compose";
import { composeSonatina } from "./sonatina/compose";
import { createRandomSource, createRng, randomSeed } from "./sonatina/rng";
import { composeTechno } from "./techno/compose";

// Shared voice vocabulary: bass is the low line, trumpet the jazz lead.
// Lead is melody in sonatina/nocturne/pop/ambient, comp in jazz, synth stab
// in techno; pad is sustained comp in ambient/pop but sampled bass in techno.
// Piano/cello/violin voices are techno sampled colours only.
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
	ambient: () => composeAmbientPiece(createRng(randomSeed())),
	jazz: () => composeJazz(createRandomSource(randomSeed())),
	nocturne: () => composeNocturne(createRandomSource(randomSeed())),
	pop: () => composePopPiece(randomSeed()),
	sonatina: () => composeSonatina(randomSeed()),
	techno: () => composeTechno(createRandomSource(randomSeed())),
};

export function compositionForGenre(id: GenreId): Composition {
	return COMPOSITIONS[id]();
}
