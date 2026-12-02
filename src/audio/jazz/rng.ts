export type Random = () => number;

export function mulberry32(seed: number): Random {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

export function pickFrom<T>(rng: Random, items: readonly T[]): T {
	const index = Math.floor(rng() * items.length);
	const chosen = items[index];
	if (chosen === undefined) {
		throw new Error("Cannot pick from an empty list");
	}
	return chosen;
}

export function intBetween(rng: Random, low: number, high: number): number {
	return low + Math.floor(rng() * (high - low + 1));
}
