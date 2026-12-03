// Harmonic and registral building blocks for the ambient composer:
// modal colors with pentatonic-safe leads, and register bands that double
// as the voice-bank routing contract (see voices).
export interface AmbientMode {
	intervals: readonly number[];
	leadPool: readonly number[];
}

export type AmbientPalette = "droplets" | "strings" | "wash";

// Major/lydian pair with the major pentatonic (a subset of both, so the lead
// never fights the pads); dorian pairs with the minor pentatonic.
export const MODES: readonly AmbientMode[] = [
	{ intervals: [0, 2, 4, 5, 7, 9, 11], leadPool: [0, 2, 4, 7, 9] },
	{ intervals: [0, 2, 4, 6, 7, 9, 11], leadPool: [0, 2, 4, 7, 9] },
	{ intervals: [0, 2, 3, 5, 7, 9, 10], leadPool: [0, 3, 5, 7, 10] },
];

export const PALETTES: readonly AmbientPalette[] = [
	"droplets",
	"strings",
	"wash",
];

// Low pads feed the cello, high pads the violin, mid pads the sine wash,
// and the lead always feeds the piano. Every band sits inside sampled
// ranges (cello 36–60, piano 60–91, violin 72–84) so coverage stays whole.
export const LOW_BAND = { high: 60, low: 40 };
export const MID_BAND = { high: 71, low: 61 };
export const HIGH_BAND = { high: 84, low: 72 };
export const LEAD_BAND = { high: 89, low: 65 };

export const TEMPO_MIN = 52;
export const TEMPO_MAX = 68;

// A few establishing phrases, then each further phrase may cadence; the
// final tonic phrase always resolves. Phrases run 4–8 beats with a cap on
// developing phrases so runaway pieces are impossible.
export const MIN_PHRASES = 4;
export const MAX_PHRASES = 10;
export const PHRASE_LEN_MIN = 4;
export const PHRASE_LEN_MAX = 8;
export const CADENCE_CHANCE = 0.35;

// Duration emerges from the form plus a 2–8s breath; the envelope below
// only bounds the safety margin, never a preset length.
export function ambientBeatsRange(): { max: number; min: number } {
	return { max: 120, min: 20 };
}
