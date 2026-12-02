export interface SeededRandom {
	chance(probability: number): boolean;
	float(min: number, max: number): number;
	fork(): SeededRandom;
	int(min: number, max: number): number;
	next(): number;
	pick<T>(items: readonly T[]): T;
}

export function createSeededRandom(seed: number): SeededRandom {
	let state = seed >>> 0;
	const next = (): number => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
	const int = (min: number, max: number): number => {
		if (!Number.isInteger(min) || !Number.isInteger(max)) {
			throw new Error(`int bounds must be integers: ${min}–${max}`);
		}
		if (max <= min) {
			throw new Error(`int needs max above min: ${min}–${max}`);
		}
		return min + Math.floor(next() * (max - min));
	};
	const float = (min: number, max: number): number => {
		if (!(max > min)) {
			throw new Error(`float needs max above min: ${min}–${max}`);
		}
		return min + next() * (max - min);
	};
	const pick = <T>(items: readonly T[]): T => {
		if (items.length === 0) {
			throw new Error("pick needs at least one item");
		}
		const item = items[int(0, items.length)];
		if (item === undefined) {
			throw new Error("pick landed outside the items");
		}
		return item;
	};
	const chance = (probability: number): boolean => {
		if (!(probability >= 0 && probability <= 1)) {
			throw new Error(`chance needs probability in [0, 1]: ${probability}`);
		}
		return next() < probability;
	};
	const fork = (): SeededRandom => createSeededRandom(int(0, 4294967296));
	return { chance, float, fork, int, next, pick };
}

// Production entry point: the only Math.random in the audio path. Composer
// logic takes an injected SeededRandom so tests replay exact sequences.
export function randomSeed(): number {
	return Math.floor(Math.random() * 4294967296);
}
