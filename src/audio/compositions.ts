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
	// Optional per-piece tempo arch in musical time: sorted by beat, first
	// point at beat 0 matching `tempo`. Absent means constant `tempo`.
	tempoMap?: TempoPoint[];
}

export interface TempoPoint {
	beat: number;
	tempo: number;
}

// Piecewise-linear tempo in BPM at a musical beat, clamped past the ends.
// Validates the map so malformed curves fail fast instead of mistuning.
export function tempoAtBeat(composition: Composition, beat: number): number {
	if (!Number.isFinite(beat)) {
		throw new Error(`Tempo beat must be finite: ${String(beat)}`);
	}
	const map = composition.tempoMap;
	if (map === undefined) {
		return composition.tempo;
	}
	if (map.length === 0) {
		throw new Error("Tempo map must not be empty");
	}
	for (const [index, point] of map.entries()) {
		if (!Number.isFinite(point.beat) || point.beat < 0) {
			throw new Error(
				`Tempo map beat must be a finite >= 0: ${String(point.beat)}`,
			);
		}
		if (!Number.isFinite(point.tempo) || point.tempo <= 0) {
			throw new Error(
				`Tempo map tempo must be finite > 0: ${String(point.tempo)}`,
			);
		}
		if (index > 0 && !(point.beat > (map[index - 1] as TempoPoint).beat)) {
			throw new Error(
				`Tempo map beats must be strictly increasing: ${String((map[index - 1] as TempoPoint).beat)} >= ${String(point.beat)}`,
			);
		}
	}
	const first = map[0] as TempoPoint;
	if (first.beat !== 0) {
		throw new Error(`Tempo map must start at beat 0: ${String(first.beat)}`);
	}
	if (first.tempo !== composition.tempo) {
		throw new Error(
			`Tempo map must start at the nominal tempo: ${String(first.tempo)} != ${String(composition.tempo)}`,
		);
	}
	if (beat <= first.beat) {
		return first.tempo;
	}
	const last = map[map.length - 1] as TempoPoint;
	if (beat >= last.beat) {
		return last.tempo;
	}
	for (let index = 0; index < map.length - 1; index += 1) {
		const current = map[index] as TempoPoint;
		const next = map[index + 1] as TempoPoint;
		if (beat >= current.beat && beat <= next.beat) {
			const span = next.beat - current.beat;
			const ratio = (beat - current.beat) / span;
			return current.tempo + ratio * (next.tempo - current.tempo);
		}
	}
	return last.tempo;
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
