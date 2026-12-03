// Transposable Polish carol incipits for the carol composer: every motif
// is semitone offsets from its own local tonic so a piece can re-tonicize
// per seed. Sources normalized from spiewnik prints and letter-string
// transcriptions; transpose by adding a constant to every offset.
export type CarolId =
	| "bogSieRodzi"
	| "cichaNoc"
	| "hejWDzien"
	| "jezusMalusienki"
	| "lulajze"
	| "ojMaluski"
	| "przybiezeli";

export type CarolMode = "major" | "minor";

export interface CarolMotif {
	beatsPerNote: readonly number[];
	id: CarolId;
	mode: CarolMode;
	offsets: readonly number[];
	source: string;
}

// Lulajze Jezuniu: major lullaby 3/4, scale degrees 5-8-9-8-7-6-5 over one
// beat each. Matches G-major harmonization G / Am / D7 / G in spiewniks.
const lulajze: CarolMotif = {
	beatsPerNote: [1, 1, 1, 1, 1, 1, 1],
	id: "lulajze",
	mode: "major",
	offsets: [7, 12, 14, 12, 11, 9, 7],
	source: "Lulajze Jezuniu, 17th-c. lullaby, first print 1705 Poznan archive",
};

// Bóg się rodzi: major polonaise 3/4 (Karpiński 1792), dotted fanfare
// incipit on degrees 5-8-8-8-9-8-7.
const bogSieRodzi: CarolMotif = {
	beatsPerNote: [0.75, 0.25, 1, 1, 1, 1, 2],
	id: "bogSieRodzi",
	mode: "major",
	offsets: [7, 12, 12, 12, 14, 12, 11],
	source: "Bog sie rodzi, F. Karpinski 1792, polonaise 3/4",
};

// Przybieżeli do Betlejem: major 2/4 (Siedlecki 1878 / Mioduszewski 1843).
// Four phrases ending on C8, C8, E, C; phrase ends stretch to one beat.
const przybiezeli: CarolMotif = {
	beatsPerNote: [
		0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5,
		0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 0.5,
		0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1,
	],
	id: "przybiezeli",
	mode: "major",
	offsets: [
		0, 11, 0, 2, 4, 2, 4, 5, 7, 9, 7, 12, 11, 12, 14, 16, 14, 16, 17, 19, 21,
		19, 12, 7, 7, 7, 9, 7, 5, 4, 5, 5, 5, 7, 5, 4, 2, 4, 5, 9, 4, 2, 0,
	],
	source: "Przybiezeli do Betlejem, Siedlecki 1878 / Mioduszewski 1843, 2/4",
};

// Cicha noc: major 6/8 (Gruber/Mohr 1818, Polish Maszynski ~1930).
// Siciliano 9/8 lilt grouped 1.5 + 1 + 0.5, normalized to beats.
const cichaNoc: CarolMotif = {
	beatsPerNote: [
		1.5, 1, 0.5, 1.5, 1, 0.5, 1.5, 1, 0.5, 1.5, 1, 0.5, 1.5, 1, 0.5, 1.5, 1,
		0.5, 1.5, 1, 0.5, 1.5, 1, 0.5, 1.5, 1, 0.5,
	],
	id: "cichaNoc",
	mode: "major",
	offsets: [
		7, 9, 7, 4, 7, 9, 7, 4, 2, 14, 11, 11, 12, 12, 12, 7, 9, 9, 5, 12, 11, 9, 7,
		9, 7, 4, 4,
	],
	source: "Cicha noc, Gruber/Mohr 1818, Polish Maszynski ~1930, 6/8",
};

// Jezus malusieńki: A-minor kujawiak 3/4 with G# leading tone. One beat
// per syllable; the mazurka lengthening on beat 2 is a render nuance, so
// the stored grid stays uniform and bar math stays trivial.
const jezusMalusienki: CarolMotif = {
	beatsPerNote: [
		1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
		1, 1, 1, 1, 1, 1,
	],
	id: "jezusMalusienki",
	mode: "minor",
	offsets: [
		0, 3, 2, 1, 0, 1, -5, 0, 3, 2, 1, 0, 1, -5, -5, -2, 0, 1, 1, -4, 0, 1, 3, 3,
		5, 3, 1, -3, -4, 0, -1,
	],
	source: "Jezus malusienki, kujawiak 3/4, A minor with G# leading tone",
};

// Oj Maluśki: Podhale pastoral, major with raised-4th góralski colour.
// Lilting 2 + 1 beats; the sharp variant marks the dialect per seed.
const ojMaluski: CarolMotif = {
	beatsPerNote: [2, 1, 2, 1, 2, 1],
	id: "ojMaluski",
	mode: "major",
	offsets: [9, 12, 9, 5, 4, 7],
	source: "Oj Maluski Maluski, Podhale pastoraka, major with Lydian colour",
};

export const OJ_MALUSKI_SHARP_VARIANT: readonly number[] = [9, 12, 9, 6, 4, 7];

// Hej w dzień narodzenia: góralska/krakowiak major 2/4 on degrees
// 1-3-5-6-5-3-2-1; off-beat accents are a render nuance.
const hejWDzien: CarolMotif = {
	beatsPerNote: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
	id: "hejWDzien",
	mode: "major",
	offsets: [0, 4, 7, 9, 7, 4, 2, 0],
	source: "Hej w dzien narodzenia, goralska/krakowiak major 2/4",
};

export const CAROLS: Record<CarolId, CarolMotif> = {
	bogSieRodzi,
	cichaNoc,
	hejWDzien,
	jezusMalusienki,
	lulajze,
	ojMaluski,
	przybiezeli,
};

export const MINOR_LULLABIES: readonly CarolId[] = ["jezusMalusienki"];

export const MAJOR_PASTORALS: readonly CarolId[] = [
	"bogSieRodzi",
	"przybiezeli",
	"cichaNoc",
];

export const PODHALE_TUNES: readonly CarolId[] = ["ojMaluski", "hejWDzien"];

export const TRIO_LULLABY_CHOICES: readonly CarolId[] = [
	"lulajze",
	"jezusMalusienki",
];

export function transpose(
	offsets: readonly number[],
	tonicMidi: number,
): number[] {
	return offsets.map((offset) => tonicMidi + offset);
}

export function modeOf(carol: CarolId | CarolMotif): CarolMode {
	const motif = typeof carol === "string" ? CAROLS[carol] : carol;
	if (motif === undefined) {
		throw new Error(`Unknown carol: ${String(carol)}`);
	}
	return motif.mode;
}

// Storm tonics with their relative-major Trio resolution, mirroring the
// B-minor -> B-major/D-major nostalgia move at concert pitch.
export interface CarolKey {
	relativeMajorPc: number;
	stormMinorPc: number;
}

export const CAROL_KEYS: readonly CarolKey[] = [
	{ relativeMajorPc: 2, stormMinorPc: 11 },
	{ relativeMajorPc: 5, stormMinorPc: 2 },
	{ relativeMajorPc: 9, stormMinorPc: 6 },
];

export interface CarolSelection {
	outer: CarolId;
	podhale: CarolId | null;
	trio: CarolId;
}

export function pickCarols(
	random: () => number,
	seed?: number,
): CarolSelection {
	const trioPool: readonly CarolId[] =
		seed !== undefined && seed % 2 === 1
			? ["jezusMalusienki"]
			: TRIO_LULLABY_CHOICES;
	const trioIndex = Math.floor(random() * trioPool.length);
	const trio = trioPool[trioIndex] as CarolId;
	const outerPool = MAJOR_PASTORALS.filter((id) => id !== trio);
	const outerIndex = Math.floor(random() * outerPool.length);
	const outer = (outerPool[outerIndex] ?? MAJOR_PASTORALS[0]) as CarolId;
	const usePodhale = seed !== undefined ? seed % 2 === 0 : random() < 0.5;
	if (!usePodhale) {
		return { outer, podhale: null, trio };
	}
	const podhaleIndex = Math.floor(random() * PODHALE_TUNES.length);
	const podhale = PODHALE_TUNES[podhaleIndex] as CarolId;
	return { outer, podhale, trio };
}

// Single-tempo emulation of two tempi: storm figuration is 16th-note
// churn at the same BPM where the Trio sings in half/whole notes.
export const CAROL_TEMPO_MIN = 112;
export const CAROL_TEMPO_MAX = 138;

export const CAROL_A_BARS_MIN = 8;
export const CAROL_A_BARS_MAX = 12;
export const CAROL_B_BARS = 8;
export const CAROL_TAG_BARS_MIN = 2;
export const CAROL_TAG_BARS_MAX = 4;

export function carolBeatsRange(): { max: number; min: number } {
	const minBars = CAROL_A_BARS_MIN * 2 + CAROL_B_BARS + CAROL_TAG_BARS_MIN;
	const maxBars = CAROL_A_BARS_MAX * 2 + CAROL_B_BARS + CAROL_TAG_BARS_MAX;
	return { max: maxBars * 4, min: minBars * 4 };
}
