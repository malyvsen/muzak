import { pickFrom, type Random } from "./rng";

export type ChordQuality = "dom7" | "maj7" | "min7";

export interface ChordSymbol {
	quality: ChordQuality;
	root: number;
}

type FormName = "aaba32" | "blues12" | "sixteen";

export interface JazzForm {
	bars: ChordSymbol[];
	name: FormName;
}

const HORN_FRIENDLY_TONICS = [0, 2, 3, 5, 7, 10] as const;

export function pickTempo(rng: Random): number {
	return 108 + Math.floor(rng() * (176 - 108 + 1));
}

export function pickTonic(rng: Random): number {
	return pickFrom(rng, HORN_FRIENDLY_TONICS);
}

export function buildForm(rng: Random, tonic: number): JazzForm {
	const names: FormName[] = ["blues12", "sixteen", "aaba32"];
	const name = pickFrom(rng, names);
	if (name === "blues12") {
		return { bars: bluesBars(tonic), name };
	}
	if (name === "sixteen") {
		return { bars: sixteenBars(tonic), name };
	}
	return { bars: aabaBars(tonic), name };
}

export function chordToneSemitones(quality: ChordQuality): readonly number[] {
	if (quality === "maj7") {
		return [0, 4, 7, 11];
	}
	if (quality === "min7") {
		return [0, 3, 7, 10];
	}
	return [0, 4, 7, 10];
}

function bluesBars(tonic: number): ChordSymbol[] {
	const one = { quality: "dom7", root: tonic } as const;
	const four = {
		quality: "dom7",
		root: (tonic + 5) % 12,
	} as const;
	const five = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	} as const;
	const two = {
		quality: "min7",
		root: (tonic + 2) % 12,
	} as const;
	return [
		{ ...one },
		{ ...four },
		{ ...one },
		{ ...one },
		{ ...four },
		{ ...four },
		{ ...one },
		{ ...two },
		{ ...five },
		{ ...four },
		{ ...one },
		{ ...five },
	];
}

function sixteenBars(tonic: number): ChordSymbol[] {
	const one: ChordSymbol = { quality: "maj7", root: tonic };
	const six: ChordSymbol = {
		quality: "min7",
		root: (tonic + 9) % 12,
	};
	const two: ChordSymbol = {
		quality: "min7",
		root: (tonic + 2) % 12,
	};
	const five: ChordSymbol = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	};
	const four: ChordSymbol = {
		quality: "maj7",
		root: (tonic + 5) % 12,
	};
	return [
		one,
		six,
		two,
		five,
		one,
		six,
		two,
		five,
		four,
		four,
		two,
		five,
		one,
		six,
		two,
		five,
	];
}

function aabaBars(tonic: number): ChordSymbol[] {
	const sectionA = eightA(tonic);
	const bridge = [
		{ quality: "dom7", root: (tonic + 4) % 12 },
		{ quality: "dom7", root: (tonic + 4) % 12 },
		{ quality: "dom7", root: (tonic + 9) % 12 },
		{ quality: "dom7", root: (tonic + 9) % 12 },
		{ quality: "dom7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
	] as ChordSymbol[];
	return [...sectionA, ...sectionA, ...bridge, ...sectionA];
}

function eightA(tonic: number): ChordSymbol[] {
	const one: ChordSymbol = { quality: "maj7", root: tonic };
	const six: ChordSymbol = {
		quality: "min7",
		root: (tonic + 9) % 12,
	};
	const two: ChordSymbol = {
		quality: "min7",
		root: (tonic + 2) % 12,
	};
	const five: ChordSymbol = {
		quality: "dom7",
		root: (tonic + 7) % 12,
	};
	return [one, six, two, five, one, six, two, five];
}
