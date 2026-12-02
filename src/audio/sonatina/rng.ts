// Seeded RNG for the sonatina composer. State is passed in and out so
// generation stays pure and deterministic: same seed, same piece.
export interface Rng {
	readonly state: number;
}

export function createRng(seed: number): Rng {
	if (!Number.isFinite(seed)) {
		throw new Error(`RNG seed must be finite: ${String(seed)}`);
	}
	return { state: Math.trunc(seed) >>> 0 };
}

// Mulberry32 single step: uniform float in [0, 1).
export function nextFloat(rng: Rng): { rng: Rng; value: number } {
	let state = rng.state >>> 0;
	state = (state + 0x6d2b79f5) >>> 0;
	let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	const value = ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	return { rng: { state }, value };
}

export function nextInt(
	rng: Rng,
	min: number,
	maxExclusive: number,
): { rng: Rng; value: number } {
	if (!Number.isInteger(min) || !Number.isInteger(maxExclusive)) {
		throw new Error(
			`RNG range bounds must be integers: ${min}–${maxExclusive}`,
		);
	}
	if (maxExclusive <= min) {
		throw new Error(`RNG range is empty: ${min}–${maxExclusive}`);
	}
	const span = maxExclusive - min;
	const step = nextFloat(rng);
	return { rng: step.rng, value: min + Math.floor(step.value * span) };
}

export function pick<T>(rng: Rng, items: readonly T[]): { rng: Rng; value: T } {
	if (items.length === 0) {
		throw new Error("Cannot pick from an empty list");
	}
	const step = nextInt(rng, 0, items.length);
	const value = items[step.value] as T;
	return { rng: step.rng, value };
}
