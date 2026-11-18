export type GenreId =
	| "ambient"
	| "classical"
	| "invention"
	| "jazz"
	| "sonatina"
	| "techno";

export interface Genre {
	bpm: number;
	catalog: string;
	id: GenreId;
	name: string;
	palette: { a: string; b: string; c: string };
	sub: string;
}

export const genres: Genre[] = [
	{
		bpm: 100,
		catalog: "000",
		id: "invention",
		name: "インヴェンション",
		palette: { a: "#9db8ff", b: "#fff7c2", c: "#ffd9e8" },
		sub: "INVENTION · 100 BPM",
	},
	{
		bpm: 116,
		catalog: "001",
		id: "sonatina",
		name: "ソナチネ",
		palette: { a: "#ffe9a3", b: "#9db8ff", c: "#ffb3c7" },
		sub: "SONATINA · 116 BPM",
	},
	{
		bpm: 60,
		catalog: "002",
		id: "classical",
		name: "クラシック",
		palette: { a: "#9db8ff", b: "#ffd9e8", c: "#fff7c2" },
		sub: "CLASSICAL PIANO · 60 BPM",
	},
	{
		bpm: 92,
		catalog: "003",
		id: "jazz",
		name: "ジャズ",
		palette: { a: "#ffb13d", b: "#2b4bff", c: "#ff5da2" },
		sub: "JAZZ · 92 BPM",
	},
	{
		bpm: 60,
		catalog: "004",
		id: "ambient",
		name: "アンビエント",
		palette: { a: "#7db4ff", b: "#ff9de2", c: "#fff7c2" },
		sub: "AMBIENT · 60 BPM",
	},
	{
		bpm: 128,
		catalog: "005",
		id: "techno",
		name: "テクノ",
		palette: { a: "#3dff9e", b: "#4d6bff", c: "#ff5da2" },
		sub: "TECHNO · 128 BPM",
	},
];

export function genreById(id: GenreId): Genre {
	const genre = genres.find((candidate) => candidate.id === id);
	if (genre === undefined) {
		throw new Error(`Unknown genre: ${id}`);
	}
	return genre;
}

export function genreAt(index: number): Genre {
	const genre =
		genres[((index % genres.length) + genres.length) % genres.length];
	if (genre === undefined) {
		throw new Error(`Genre index out of range: ${index}`);
	}
	return genre;
}
