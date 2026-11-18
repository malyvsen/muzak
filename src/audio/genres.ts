export type GenreId =
	| "ambient"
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
	palette: { a: string; b: string; c: string };
	sub: string;
}

export const genres: Genre[] = [
	{
		bpm: 116,
		catalog: "000",
		id: "sonatina",
		name: "ソナチネ",
		palette: { a: "#ffe9a3", b: "#9db8ff", c: "#ffb3c7" },
		sub: "SONATINA · 116 BPM",
	},
	{
		bpm: 58,
		catalog: "001",
		id: "nocturne",
		name: "ノクターン",
		palette: { a: "#2b4bff", b: "#8f9bff", c: "#c7d0ff" },
		sub: "NOCTURNE · 58 BPM",
	},
	{
		bpm: 92,
		catalog: "002",
		id: "jazz",
		name: "ジャズ",
		palette: { a: "#ffb13d", b: "#2b4bff", c: "#ff5da2" },
		sub: "JAZZ · 92 BPM",
	},
	{
		bpm: 60,
		catalog: "003",
		id: "ambient",
		name: "アンビエント",
		palette: { a: "#7db4ff", b: "#ff9de2", c: "#fff7c2" },
		sub: "AMBIENT · 60 BPM",
	},
	{
		bpm: 128,
		catalog: "004",
		id: "techno",
		name: "テクノ",
		palette: { a: "#3dff9e", b: "#4d6bff", c: "#ff5da2" },
		sub: "TECHNO · 128 BPM",
	},
	{
		bpm: 104,
		catalog: "005",
		id: "pop",
		name: "ポップ",
		palette: { a: "#ff7ab8", b: "#6d5bff", c: "#ffd166" },
		sub: "POP · 104 BPM",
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
