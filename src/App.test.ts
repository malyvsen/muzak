import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
	clampVolume,
	litDotCount,
	VOLUME_COLS,
	VOLUME_DOTS,
	VOLUME_ROWS,
	VOLUME_STEP,
	volumeFromFractions,
} from "./volume";

describe("volume grid", () => {
	test("is a 4x10 grid of 40 flat 6px dots", () => {
		expect(VOLUME_COLS).toBe(4);
		expect(VOLUME_ROWS).toBe(10);
		expect(VOLUME_DOTS).toBe(40);
		expect(cssRule(".volume-matrix")).toMatch(/display\s*:\s*grid/);
		expect(cssRule(".volume-matrix")).toMatch(
			/grid-template-columns\s*:\s*repeat\(\s*4\s*,\s*auto\s*\)/,
		);
		expect(cssRule(".volume-matrix")).toMatch(/gap\s*:\s*7px/);
		expect(cssRule(".volume-matrix i")).toMatch(/width\s*:\s*6px/);
		expect(cssRule(".volume-matrix i")).toMatch(/height\s*:\s*6px/);
		expect(cssRule(".volume-matrix i")).toMatch(/border-radius\s*:\s*50%/);
	});

	test("sits unboxed on the panel with dark off dots", () => {
		const wrap = cssRule(".volume");
		expect(wrap).toMatch(/display\s*:\s*flex/);
		expect(wrap).toMatch(/align-items\s*:\s*center/);
		expect(wrap).toMatch(/justify-content\s*:\s*center/);
		expect(wrap).toMatch(/background\s*:\s*transparent/);
		expect(wrap).not.toMatch(/box-shadow\s*:/);
		const dot = cssRule(".volume-matrix i");
		expect(dot).toMatch(/#7f7d77/);
		expect(dot).toMatch(/inset/);
	});

	test("shows a visible focus ring", () => {
		const focus = cssRule(".volume-matrix:focus-visible");
		expect(focus).toMatch(/outline/);
		expect(focus).toMatch(/#2fffc4/);
	});
});

describe("volume fill", () => {
	test("lights round(volume / 100 * 40) dots", () => {
		expect(litDotCount(0)).toBe(0);
		expect(litDotCount(50)).toBe(20);
		expect(litDotCount(70)).toBe(28);
		expect(litDotCount(100)).toBe(40);
	});

	test("glows lit dots emerald with soft bloom", () => {
		const lit = cssRule(".volume-matrix i.lit");
		expect(lit).toMatch(/#2fffc4/);
		expect(lit).toMatch(/0\s*0\s*10px\s*#2fffc4/);
		expect(lit).toMatch(/0\s*0\s*3px\s*#2fffc4/);
		expect(lit).not.toMatch(/gradient/);
	});
});

describe("volume gestures", () => {
	test("maps the top edge to 100 and the bottom-left corner to 0", () => {
		expect(volumeFromFractions(0.5, 0)).toBe(100);
		expect(volumeFromFractions(0, 0)).toBe(100);
		expect(volumeFromFractions(0, 1)).toBe(0);
	});

	test("maps each dot to its own volume", () => {
		expect(volumeFromFractions(0.125, 0.95)).toBe(3);
		expect(volumeFromFractions(0.375, 0.95)).toBe(5);
		expect(volumeFromFractions(0.875, 0.05)).toBe(100);
	});

	test("steps one dot at a time within 0-100", () => {
		expect(VOLUME_STEP).toBe(3);
		expect(clampVolume(70 + VOLUME_STEP)).toBe(73);
		expect(clampVolume(70 - VOLUME_STEP)).toBe(67);
		expect(clampVolume(101)).toBe(100);
		expect(clampVolume(-1)).toBe(0);
	});
});

describe("genre pixel", () => {
	test("lights the selected genre pixel regardless of playback state", () => {
		const source = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
		expect(source).toMatch(/candidate\.id === genreId \? "on"/);
		expect(source).not.toMatch(/playing && candidate\.id === genreId/);
	});

	test("stays solid orange when paused", () => {
		expect(cssRule(".pixels i")).toMatch(/#3a3a3a/);
		expect(cssRule(".pixels i.on")).toMatch(/background\s*:\s*var\(--accent\)/);
		const paused = cssRule(".paused .pixels i.on");
		expect(paused).toMatch(/animation\s*:\s*none/);
		expect(paused).not.toMatch(/blink/);
	});

	test("blinks while playing", () => {
		expect(cssRule(".pixels i.on")).toMatch(
			/animation\s*:\s*blink 1\.1s steps\(2\) infinite/,
		);
		const css = readFileSync(new URL("./App.css", import.meta.url), "utf8");
		expect(css).toMatch(
			/@keyframes blink\s*\{\s*50%\s*\{\s*opacity\s*:\s*0\.25/,
		);
	});
});

describe("layout isolation", () => {
	test("locks the device row so rail content cannot stretch the display", () => {
		expect(cssRule(".device")).toMatch(
			/grid-template-rows\s*:\s*minmax\(\s*0\s*,\s*1fr\s*\)/,
		);
	});

	test("lets both cells shrink below intrinsic size", () => {
		expect(cssRule(".display")).toMatch(/min-height\s*:\s*0/);
		expect(cssRule(".display")).toMatch(/min-width\s*:\s*0/);
		expect(cssRule(".rail")).toMatch(/min-height\s*:\s*0/);
		expect(cssRule(".rail")).toMatch(/min-width\s*:\s*0/);
	});

	test("contains rail overflow inside its own cell", () => {
		const rail = cssRule(".rail");
		expect(rail).toMatch(/overflow\s*:\s*(hidden|clip)/);
		expect(rail).toMatch(/max-height\s*:\s*100%/);
	});
});

function cssRule(selector: string): string {
	const css = readFileSync(new URL("./App.css", import.meta.url), "utf8");
	const match = css.match(
		new RegExp(`${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`),
	);
	if (match === null || match[1] === undefined) {
		throw new Error(`${selector} rule not found in App.css`);
	}
	return match[1];
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
