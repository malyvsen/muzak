import { describe, expect, test } from "vitest";
import {
	createRng,
	createSeededRandom,
	intBetween,
	nextFloat,
	nextInt,
	pick,
	pickFrom,
} from "./rng";

function sequence(seed: number, count: number): number[] {
	let rng = createRng(seed);
	const out: number[] = [];
	for (let index = 0; index < count; index += 1) {
		const step = nextFloat(rng);
		rng = step.rng;
		out.push(step.value);
	}
	return out;
}

describe("sonatina rng", () => {
	test("same seed replays the same sequence", () => {
		expect(sequence(7, 20)).toEqual(sequence(7, 20));
		expect(sequence(0, 20)).toEqual(sequence(0, 20));
	});

	test("different seeds diverge", () => {
		expect(sequence(1, 20)).not.toEqual(sequence(2, 20));
	});

	test("floats stay in [0, 1)", () => {
		for (const value of sequence(1234, 200)) {
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThan(1);
		}
	});

	test("state threads through without mutating the input", () => {
		const start = createRng(42);
		const first = nextFloat(start);
		expect(start.state).toBe(42 >>> 0);
		const second = nextFloat(first.rng);
		expect(second.value).toBe(sequence(42, 2)[1]);
		expect(first.rng.state).not.toBe(start.state);
	});

	test("nextInt stays in range and rejects empty ranges", () => {
		let rng = createRng(99);
		for (let index = 0; index < 200; index += 1) {
			const step = nextInt(rng, 72, 85);
			rng = step.rng;
			expect(step.value).toBeGreaterThanOrEqual(72);
			expect(step.value).toBeLessThan(85);
		}
		expect(() => nextInt(createRng(1), 5, 5)).toThrow();
	});

	test("pick returns members and rejects empty lists", () => {
		const keys = ["C", "G", "F", "D"] as const;
		let rng = createRng(5);
		for (let index = 0; index < 50; index += 1) {
			const step = pick(rng, keys);
			rng = step.rng;
			expect(keys).toContain(step.value);
		}
		expect(() => pick(createRng(1), [])).toThrow();
		expect(pick(createRng(3), keys).value).toBe(pick(createRng(3), keys).value);
	});

	test("seeded closure replays the same sequence as threaded draws", () => {
		const random = createSeededRandom(7);
		let rng = createRng(7);
		for (let index = 0; index < 20; index += 1) {
			const step = nextFloat(rng);
			rng = step.rng;
			expect(random()).toBe(step.value);
		}
		expect(createSeededRandom(7)()).toBe(createSeededRandom(7)());
	});

	test("pickFrom returns members and rejects empty lists", () => {
		const keys = ["C", "G", "F", "D"] as const;
		const random = createSeededRandom(5);
		for (let index = 0; index < 50; index += 1) {
			expect(keys).toContain(pickFrom(random, keys));
		}
		expect(() => pickFrom(createSeededRandom(1), [])).toThrow();
	});

	test("intBetween spans inclusive bounds and rejects bad ranges", () => {
		const random = createSeededRandom(99);
		for (let index = 0; index < 200; index += 1) {
			const value = intBetween(random, 1, 2);
			expect(value).toBeGreaterThanOrEqual(1);
			expect(value).toBeLessThanOrEqual(2);
		}
		const seen = new Set<number>();
		const wide = createSeededRandom(3);
		for (let index = 0; index < 200; index += 1) {
			seen.add(intBetween(wide, 2, 4));
		}
		expect(seen).toEqual(new Set([2, 3, 4]));
		expect(() => intBetween(createSeededRandom(1), 2, 1)).toThrow();
	});
});
