import { nextFloat, type RandomSource, type Rng } from "./rng";

// Composed velocities keep the 0.01–1 contract asserted in
// compositions.test.ts; per-piece multipliers can push loud voices over 1,
// so clamp at the edge.
export function clampVelocity(velocity: number): number {
	return Math.min(1, Math.max(0.01, velocity));
}

// Per-piece balance: consecutive pieces of the same genre differ slightly
// but stay idiomatic. Groove genres swing wider (±10%); acoustic pairs
// sharing one sampler stay tighter (±5%).
export function wideLift(random: RandomSource): number {
	return 0.9 + random() * 0.2;
}

export function subtleLift(random: RandomSource): number {
	return 0.95 + random() * 0.1;
}

export function nextSubtleLift(rng: Rng): { rng: Rng; value: number } {
	const step = nextFloat(rng);
	return { rng: step.rng, value: 0.95 + step.value * 0.1 };
}
