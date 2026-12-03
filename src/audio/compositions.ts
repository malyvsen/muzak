import { composeAmbientPiece } from "./ambient/compose";
import { composeCarol } from "./carol/compose";
import type { GenreId } from "./genres";
import { composeJazz } from "./jazz/compose";
import { composeNocturne } from "./nocturne/compose";
import { composePopPiece } from "./pop/compose";
import { randomSeed } from "./rng";
import { composeSonatina } from "./sonatina/compose";
import { composeTechno } from "./techno/compose";

// Shared voice vocabulary: bass is the low line, trumpet the jazz lead.
// Lead is melody in sonatina/nocturne/carol/pop/ambient, comp in jazz,
// synth stab in techno; pad is sustained comp in ambient/pop but sampled
// bass in techno. Piano/cello/violin voices are techno sampled colours only.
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
// in: every genre takes a seed and composes fresh pieces, never a frozen loop.
const COMPOSITIONS: Record<GenreId, (seed?: number) => Composition> = {
	ambient: composeAmbientPiece,
	carol: composeCarol,
	jazz: composeJazz,
	nocturne: composeNocturne,
	pop: composePopPiece,
	sonatina: composeSonatina,
	techno: composeTechno,
};

export function compositionForGenre(
	id: GenreId,
	seed: number = randomSeed(),
): Composition {
	return COMPOSITIONS[id](seed);
}
