// Transposable Polish carol incipits for the carol composer: every motif
// is semitone offsets from its own local tonic so a piece can re-tonicize
// per seed. Sources normalized from spiewnik prints and letter-string
// transcriptions; transpose by adding a constant to every offset.
import { intBetween, pickFrom, type RandomSource } from "../rng";
import { type CarolCharacter, carolCharacter } from "./character";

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
	id: string;
	mode: CarolMode;
	offsets: readonly number[];
	source: string;
}

export interface CarolSelection<Id extends string = CarolId> {
	contrast: Id;
	protagonist: Id;
	repriseTail: Id;
}

type CarolKeyMove = "nostalgia" | "dominant" | "subdominant";

export interface CarolKey {
	middlePc: number;
	move: CarolKeyMove;
	outerPc: number;
}

export type CarolArchetype = "stormFrame" | "cradleFrame" | "danceFrame";

export interface CarolDesign {
	aBars: number;
	archetype: CarolArchetype;
	bBars: number;
	tagBars: number;
	tempo: number;
}

export interface MotifSlice {
	beatsPerNote: readonly number[];
	offsets: readonly number[];
}

export type CarolCatalog<Id extends string = CarolId> = Readonly<
	Record<Id, CarolMotif>
>;

// Playable band for the single-tempo engine: outer figuration runs at the
// same BPM where the middle section sings in longer notes.
export const CAROL_TEMPO_MIN = 100;
export const CAROL_TEMPO_MAX = 144;

export const CAROL_A_BARS_MIN = 6;
export const CAROL_A_BARS_MAX = 12;
export const CAROL_B_BARS_MIN = 6;
export const CAROL_B_BARS_MAX = 10;
export const CAROL_TAG_BARS_MIN = 2;
export const CAROL_TAG_BARS_MAX = 4;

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
const PRZYBIEZELI_PHRASE_ENDS: readonly number[] = [11, 22, 29, 42];
const przybiezeli: CarolMotif = {
	beatsPerNote: Array.from({ length: 43 }, (_, index) =>
		PRZYBIEZELI_PHRASE_ENDS.includes(index) ? 1 : 0.5,
	),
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
	beatsPerNote: Array.from({ length: 9 }, () => [1.5, 1, 0.5]).flat(),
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
	beatsPerNote: Array.from({ length: 31 }, () => 1),
	id: "jezusMalusienki",
	mode: "minor",
	offsets: [
		0, 3, 2, 1, 0, 1, -5, 0, 3, 2, 1, 0, 1, -5, -5, -2, 0, 1, 1, -4, 0, 1, 3, 3,
		5, 3, 1, -3, -4, 0, -1,
	],
	source: "Jezus malusienki, kujawiak 3/4, A minor with G# leading tone",
};

// Oj Maluśki: Podhale pastoral, major with raised-4th góralski colour.
// Lilting 2 + 1 beats; the sharp variant marks the dialect per piece.
const ojMaluski: CarolMotif = {
	beatsPerNote: [2, 1, 2, 1, 2, 1],
	id: "ojMaluski",
	mode: "major",
	offsets: [9, 12, 9, 5, 4, 7],
	source: "Oj Maluski Maluski, Podhale pastoraka, major with Lydian colour",
};

const OJ_MALUSKI_LYDIAN_OFFSETS: readonly number[] = [9, 12, 9, 6, 4, 7];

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

// One protagonist carries the piece: uniform over the catalog so adding a
// carol means only adding its notes. Contrast partners favor complementary
// characters (lullaby vs dance/fanfare), with a small uniform floor keeping
// every pairing reachable.
export function pickCarols(random: RandomSource): CarolSelection<CarolId>;
export function pickCarols<Id extends string>(
	random: RandomSource,
	catalog: CarolCatalog<Id>,
): CarolSelection<Id>;
export function pickCarols<Id extends string>(
	random: RandomSource,
	catalog: CarolCatalog<Id> = CAROLS as unknown as CarolCatalog<Id>,
): CarolSelection<Id> {
	const ids = Object.keys(catalog) as Id[];
	const protagonist = pickFrom(random, ids);
	const characters = new Map<Id, CarolCharacter>();
	for (const id of ids) {
		characters.set(id, carolCharacter(catalog[id] as CarolMotif));
	}
	const protagonistCharacter = characters.get(protagonist) as CarolCharacter;
	const candidates = ids.filter((id) => id !== protagonist);
	const weights = candidates.map(
		(id) =>
			Math.exp(
				CONTRAST_BETA *
					characterDistance(
						protagonistCharacter,
						characters.get(id) as CarolCharacter,
					),
			) + CONTRAST_FLOOR,
	);
	const contrast = pickByWeights(random, candidates, weights);
	const repriseTail = pickFrom(random, ids);
	return { contrast, protagonist, repriseTail };
}

export function characterDistance(
	a: CarolCharacter,
	b: CarolCharacter,
): number {
	return (
		Math.abs(a.density - b.density) +
		Math.abs(a.stepwiseFraction - b.stepwiseFraction) +
		Math.abs(a.grandeur - b.grandeur)
	);
}

// Piece frame sampled from the protagonist character: calm grandeur favors
// a turbulent outer, calm without grandeur a sustained one, drive a danced
// one. Temperature keeps every frame reachable for every carol.
export function sampleDesign(
	random: RandomSource,
	character: CarolCharacter,
): CarolDesign {
	const archetype = sampleArchetype(random, character);
	const aBars = sampleABars(random, character.totalBeats, archetype);
	const bBars = sampleBBars(random, character.totalBeats, archetype);
	const tagBars = sampleTagBars(random, character.grandeur, archetype);
	const tempo = sampleTempo(random, character.drive, archetype);
	return { aBars, archetype, bBars, tagBars, tempo };
}

// Key trajectory sampled from mode and character: minor protagonists resolve
// to their relative major; major lullabies take the minor-third nostalgia,
// energetic dances incline to the dominant or subdominant instead. Tonics
// stay near bass 33 and lead 60/62 via transposition so registers never
// leave the sampled band.
export function sampleKeys(
	random: RandomSource,
	mode: CarolMode,
	character: CarolCharacter,
): CarolKey {
	const outerPc = intBetween(random, 0, 11);
	if (mode === "minor") {
		return { middlePc: (outerPc + 3) % 12, move: "nostalgia", outerPc };
	}
	const moves: CarolKeyMove[] = ["nostalgia", "dominant", "subdominant"];
	const move = pickByWeights(
		random,
		moves,
		softmax(
			[
				1.5 * character.calm + 0.5 * character.grandeur,
				1.5 * character.drive,
				character.drive + 0.5 * character.calm,
			],
			SOFTMAX_TEMPERATURE,
		),
	);
	const interval = move === "nostalgia" ? 3 : move === "dominant" ? 7 : 5;
	return { middlePc: (outerPc + interval) % 12, move, outerPc };
}

export function carolBeatsRange(): { max: number; min: number } {
	const minBars = CAROL_A_BARS_MIN * 2 + CAROL_B_BARS_MIN + CAROL_TAG_BARS_MIN;
	const maxBars = CAROL_A_BARS_MAX * 2 + CAROL_B_BARS_MAX + CAROL_TAG_BARS_MAX;
	return { max: maxBars * 4, min: minBars * 4 };
}

export function transpose(
	offsets: readonly number[],
	tonicMidi: number,
): number[] {
	return offsets.map((offset) => tonicMidi + offset);
}

export function modeOf(
	id: string,
	catalog: Readonly<Record<string, CarolMotif>> = CAROLS,
): CarolMode {
	const motif = catalog[id];
	if (motif === undefined) {
		throw new Error(`Unknown carol: ${id}`);
	}
	return motif.mode;
}

// Only Oj Maluśki has a dialect variant; every other tune ignores sharp.
export function resolveMotif(
	id: string,
	sharp: boolean,
	catalog: Readonly<Record<string, CarolMotif>> = CAROLS,
): CarolMotif {
	const motif = catalog[id];
	if (motif === undefined) {
		throw new Error(`Unknown carol: ${id}`);
	}
	if (id === "ojMaluski" && sharp) {
		return { ...motif, offsets: OJ_MALUSKI_LYDIAN_OFFSETS };
	}
	return motif;
}

// Leading notes fitting inside maxBeats: the outer foreshadow that names
// the tune without stating it in full.
export function motifHead(motif: CarolMotif, maxBeats: number): MotifSlice {
	const offsets: number[] = [];
	const beatsPerNote: number[] = [];
	let used = 0;
	for (const [index, offset] of motif.offsets.entries()) {
		const beats = motif.beatsPerNote[index] as number;
		if (used + beats > maxBeats + 1e-9) {
			break;
		}
		offsets.push(offset);
		beatsPerNote.push(beats);
		used += beats;
	}
	return { beatsPerNote, offsets };
}

// Trailing notes fitting inside maxBeats: the reprise tail that lands on a
// familiar cadence before the tag affirms the tonic.
export function motifTail(motif: CarolMotif, maxBeats: number): MotifSlice {
	const offsets: number[] = [];
	const beatsPerNote: number[] = [];
	let used = 0;
	for (let index = motif.offsets.length - 1; index >= 0; index -= 1) {
		const beats = motif.beatsPerNote[index] as number;
		if (used + beats > maxBeats + 1e-9) {
			break;
		}
		offsets.unshift(motif.offsets[index] as number);
		beatsPerNote.unshift(beats);
		used += beats;
	}
	return { beatsPerNote, offsets };
}

// Quotation budgets sized by the outer length: short motifs fit whole
// heads, long 23-43-note tunes fit only an incipit or cadence.
export function headBeatsFor(aBars: number): number {
	return 2 + Math.round(((aBars - 6) * 2) / 6);
}

export function tailBeatsFor(aBars: number): number {
	return 4 + Math.round(((aBars - 6) * 4) / 6);
}

const CONTRAST_BETA = 2;
const CONTRAST_FLOOR = 0.1;
const SOFTMAX_TEMPERATURE = 0.8;

function softmax(logits: readonly number[], temperature: number): number[] {
	const scaled = logits.map((logit) => logit / temperature);
	const maxLogit = Math.max(...scaled);
	const weights = scaled.map((logit) => Math.exp(logit - maxLogit));
	return weights;
}

function pickByWeights<T>(
	random: RandomSource,
	items: readonly T[],
	weights: readonly number[],
): T {
	let total = 0;
	for (const weight of weights) {
		total += weight;
	}
	let roll = random() * total;
	for (let index = 0; index < items.length; index += 1) {
		roll -= weights[index] as number;
		if (roll <= 0) {
			return items[index] as T;
		}
	}
	return items[items.length - 1] as T;
}

function sampleArchetype(
	random: RandomSource,
	character: CarolCharacter,
): CarolArchetype {
	return pickByWeights(
		random,
		["stormFrame", "cradleFrame", "danceFrame"] as const,
		softmax(
			[
				1.2 * character.calm + character.grandeur,
				1.5 * character.calm - 0.8 * character.drive + 0.3,
				1.8 * character.drive,
			],
			SOFTMAX_TEMPERATURE,
		),
	);
}

function sampleABars(
	random: RandomSource,
	totalBeats: number,
	archetype: CarolArchetype,
): number {
	let low = totalBeats <= 8 ? CAROL_A_BARS_MIN : totalBeats >= 20 ? 8 : 7;
	let high = totalBeats <= 8 ? 8 : totalBeats >= 20 ? CAROL_A_BARS_MAX : 11;
	if (archetype === "stormFrame") {
		low = Math.min(high, low + 1);
	}
	if (archetype === "danceFrame") {
		high = Math.max(low, high - 1);
	}
	return intBetween(random, low, high);
}

function sampleBBars(
	random: RandomSource,
	totalBeats: number,
	archetype: CarolArchetype,
): number {
	const minFit = Math.ceil(totalBeats / 4);
	const low = Math.max(minFit, CAROL_B_BARS_MIN);
	let high = Math.min(CAROL_B_BARS_MAX, low + 2);
	if (archetype === "cradleFrame") {
		high = Math.max(low, high - 1);
	}
	return intBetween(random, low, high);
}

function sampleTagBars(
	random: RandomSource,
	grandeur: number,
	archetype: CarolArchetype,
): number {
	const roll = random();
	let base = roll < grandeur * 0.5 ? 4 : roll < grandeur ? 3 : 2;
	if (archetype === "stormFrame" && base < 4 && random() < 0.3) {
		base += 1;
	}
	if (archetype === "danceFrame" && base > 2 && random() < 0.3) {
		base -= 1;
	}
	return Math.min(CAROL_TAG_BARS_MAX, Math.max(CAROL_TAG_BARS_MIN, base));
}

function sampleTempo(
	random: RandomSource,
	drive: number,
	archetype: CarolArchetype,
): number {
	let base = Math.round(100 + 40 * drive + (random() * 8 - 4));
	if (archetype === "danceFrame") {
		base += 4;
	}
	if (archetype === "cradleFrame") {
		base -= 4;
	}
	return Math.min(CAROL_TEMPO_MAX, Math.max(CAROL_TEMPO_MIN, base));
}
