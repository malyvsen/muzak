// "lead" is the upper line (melody or chordal stabs) and "pad" the sustained
// comp; "bass" is the low line. "trumpet" is the independent jazz lead,
// emitted by the pattern itself.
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
	| { kind: "clap" | "hat" | "kick"; time: number; velocity: number };

// Patterns emit in any order, but Tone's monophonic voices assert
// non-decreasing start times, so the engine dispatches through this sort.
export function orderEventsByTime(events: readonly MusicEvent[]): MusicEvent[] {
	return [...events].sort((a, b) => a.time - b.time);
}
