export type GenreId =
	| "ambient"
	| "carol"
	| "jazz"
	| "nocturne"
	| "pop"
	| "sonatina"
	| "techno";

export interface Genre {
	bpm: number;
	catalog: string;
	id: GenreId;
	name: string;
	palette: { orbA: string; orbB: string; orbC: string };
}

interface GenreSpec {
	bpm: number;
	id: GenreId;
	name: string;
	palette: { orbA: string; orbB: string; orbC: string };
}

// Catalog order follows closeness to classical music: bowed-string/piano
// acoustic art music first (sonatina and nocturne, then carol piano art
// music), then jazz acoustic trio, pop song idiom, and electronic club
// techno last.
const SPECS: GenreSpec[] = [
	{
		bpm: 116,
		id: "sonatina",
		name: "ソナチネ",
		palette: { orbA: "#ffe9a3", orbB: "#9db8ff", orbC: "#ffb3c7" },
	},
	{
		bpm: 58,
		id: "nocturne",
		name: "ノクターン",
		palette: { orbA: "#2b4bff", orbB: "#8f9bff", orbC: "#c7d0ff" },
	},
	{
		bpm: 126,
		id: "carol",
		name: "carol",
		palette: { orbA: "#1e3aff", orbB: "#ff4d4d", orbC: "#f5f0e6" },
	},
	{
		bpm: 60,
		id: "ambient",
		name: "アンビエント",
		palette: { orbA: "#7db4ff", orbB: "#ff9de2", orbC: "#fff7c2" },
	},
	{
		bpm: 92,
		id: "jazz",
		name: "ジャズ",
		palette: { orbA: "#ffb13d", orbB: "#2b4bff", orbC: "#ff5da2" },
	},
	{
		bpm: 104,
		id: "pop",
		name: "ポップ",
		palette: { orbA: "#ff7ab8", orbB: "#6d5bff", orbC: "#ffd166" },
	},
	{
		bpm: 128,
		id: "techno",
		name: "テクノ",
		palette: { orbA: "#3dff9e", orbB: "#4d6bff", orbC: "#ff5da2" },
	},
];

export const genres: Genre[] = SPECS.map((spec, index) => ({
	...spec,
	catalog: String(index).padStart(3, "0"),
}));

export function genreById(id: GenreId): Genre {
	return genres[genreIndexById(id)] as Genre;
}

export function genreAt(index: number): Genre {
	const genre =
		genres[((index % genres.length) + genres.length) % genres.length];
	if (genre === undefined) {
		throw new Error(`Genre index out of range: ${index}`);
	}
	return genre;
}

function genreIndexById(id: GenreId): number {
	const index = genres.findIndex((genre) => genre.id === id);
	if (index === -1) {
		throw new Error(`Unknown genre: ${id}`);
	}
	return index;
}

export function neighborGenre(id: GenreId, delta: number): Genre {
	return genreAt(genreIndexById(id) + delta);
}
