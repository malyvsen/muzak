// Seeded RNG over one mulberry32 core: the single source of randomness
// for every genre. Thread Rng through pure code; use the RandomSource
// closure where draws happen ad-hoc inside a composer.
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

// Closure form of the same core: same seed replays the same sequence.
export type RandomSource = () => number;

export function createRandomSource(seed: number): RandomSource {
	let rng = createRng(seed);
	return () => {
		const step = nextFloat(rng);
		rng = step.rng;
		return step.value;
	};
}

export function pickFrom<T>(random: RandomSource, items: readonly T[]): T {
	const item = items[Math.floor(random() * items.length)];
	if (item === undefined) {
		throw new Error("Cannot pick from an empty list");
	}
	return item;
}

// Inclusive on both ends, matching musical "1–2 choruses" counts.
export function intBetween(
	random: RandomSource,
	low: number,
	high: number,
): number {
	if (!Number.isInteger(low) || !Number.isInteger(high)) {
		throw new Error(`RNG range bounds must be integers: ${low}–${high}`);
	}
	if (high < low) {
		throw new Error(`RNG range is empty: ${low}–${high}`);
	}
	return low + Math.floor(random() * (high - low + 1));
}

export function pick<T>(rng: Rng, items: readonly T[]): { rng: Rng; value: T } {
	if (items.length === 0) {
		throw new Error("Cannot pick from an empty list");
	}
	const step = nextInt(rng, 0, items.length);
	const value = items[step.value] as T;
	return { rng: step.rng, value };
}

export function nextFloatBetween(
	rng: Rng,
	min: number,
	max: number,
): { rng: Rng; value: number } {
	if (!(max > min)) {
		throw new Error(`float needs max above min: ${min}–${max}`);
	}
	const step = nextFloat(rng);
	return { rng: step.rng, value: min + step.value * (max - min) };
}

export function nextChance(
	rng: Rng,
	probability: number,
): { rng: Rng; value: boolean } {
	if (!(probability >= 0 && probability <= 1)) {
		throw new Error(`chance needs probability in [0, 1]: ${probability}`);
	}
	const step = nextFloat(rng);
	return { rng: step.rng, value: step.value < probability };
}

// Production entry point: the only Math.random in the audio path. Every
// composer takes an injected seed so tests replay exact sequences.
export function randomSeed(): number {
	return Math.floor(Math.random() * 4294967296);
}
