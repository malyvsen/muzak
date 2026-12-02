import { describe, expect, test } from "vitest";
import { createSeededRandom, randomSeed } from "./random";

describe("seeded random", () => {
	test("same seed replays the same sequence", () => {
		const first = createSeededRandom(42);
		const second = createSeededRandom(42);
		const a = Array.from({ length: 20 }, () => first.next());
		const b = Array.from({ length: 20 }, () => second.next());
		expect(a).toEqual(b);
	});

	test("different seeds diverge", () => {
		const first = Array.from({ length: 20 }, (_, i) =>
			createSeededRandom(i).next(),
		);
		const second = Array.from({ length: 20 }, (_, i) =>
			createSeededRandom(i + 1000).next(),
		);
		expect(first).not.toEqual(second);
	});

	test("draws stay in bounds", () => {
		const rng = createSeededRandom(7);
		for (let i = 0; i < 500; i += 1) {
			expect(rng.next()).toBeGreaterThanOrEqual(0);
			expect(rng.next()).toBeLessThan(1);
			expect(rng.int(60, 91)).toBeGreaterThanOrEqual(60);
			expect(rng.int(60, 91)).toBeLessThan(91);
			expect(rng.float(50, 70)).toBeGreaterThanOrEqual(50);
			expect(rng.float(50, 70)).toBeLessThan(70);
			expect([10, 20, 30]).toContain(rng.pick([10, 20, 30]));
			expect(typeof rng.chance(0.5)).toBe("boolean");
		}
		expect(rng.chance(0)).toBe(false);
		expect(rng.chance(1)).toBe(true);
	});

	test("fork replays deterministically", () => {
		const parent = createSeededRandom(99);
		parent.next();
		const childSeedDraw = parent.fork().next();
		const replay = createSeededRandom(99);
		replay.next();
		expect(replay.fork().next()).toBe(childSeedDraw);
	});

	test("randomSeed yields a uint32", () => {
		for (let i = 0; i < 50; i += 1) {
			const seed = randomSeed();
			expect(Number.isInteger(seed)).toBe(true);
			expect(seed).toBeGreaterThanOrEqual(0);
			expect(seed).toBeLessThan(4294967296);
		}
	});

	test("invalid arguments fail fast", () => {
		const rng = createSeededRandom(1);
		expect(() => rng.int(5, 5)).toThrow();
		expect(() => rng.int(6, 5)).toThrow();
		expect(() => rng.int(0.5, 3)).toThrow();
		expect(() => rng.float(3, 3)).toThrow();
		expect(() => rng.pick([])).toThrow();
		expect(() => rng.chance(-0.1)).toThrow();
		expect(() => rng.chance(1.1)).toThrow();
	});
});
