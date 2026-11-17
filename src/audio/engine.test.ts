import { describe, expect, test, vi } from "vitest";
import { Engine, volumeToDb } from "./engine";

describe("volumeToDb", () => {
	test("maps slider 0–100 to decibels", () => {
		expect(volumeToDb(100)).toBe(0);
		expect(volumeToDb(50)).toBeLessThan(0);
		expect(volumeToDb(50)).toBeGreaterThan(volumeToDb(10));
		expect(volumeToDb(0)).toBe(-Infinity);
	});

	test("clamps outside the slider range", () => {
		expect(volumeToDb(140)).toBe(0);
		expect(volumeToDb(-20)).toBe(-Infinity);
	});
});

describe("Engine", () => {
	test("reports no analysers before start", () => {
		expect(new Engine().getAnalyser()).toBeNull();
	});

	test("accepts settings before the audio graph exists", () => {
		const engine = new Engine();
		engine.setVolume(42);
		engine.setGenre("techno");
		expect(engine.getAnalyser()).toBeNull();
	});

	test("logs failures instead of throwing", () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const bogus: string = "chiptune";
			new Engine().setGenre(bogus as "techno");
			expect(error).toHaveBeenCalled();
		} finally {
			error.mockRestore();
		}
	});
});
