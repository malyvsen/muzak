import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
	clampVolume,
	litDotCount,
	VOLUME_COLS,
	VOLUME_DOTS,
	VOLUME_ROWS,
	volumeFromFractions,
	volumeStep,
} from "./volume";

describe("volume matrix grid", () => {
	test("is a 4x10 grid of 40 flat 6px dots", () => {
		expect(VOLUME_COLS).toBe(4);
		expect(VOLUME_ROWS).toBe(10);
		expect(VOLUME_DOTS).toBe(40);
		expect(cssRule(".matrix")).toMatch(/display\s*:\s*grid/);
		expect(cssRule(".matrix")).toMatch(
			/grid-template-columns\s*:\s*repeat\(\s*4\s*,\s*auto\s*\)/,
		);
		expect(cssRule(".matrix")).toMatch(/gap\s*:\s*7px/);
		expect(cssRule(".matrix i")).toMatch(/width\s*:\s*6px/);
		expect(cssRule(".matrix i")).toMatch(/height\s*:\s*6px/);
		expect(cssRule(".matrix i")).toMatch(/border-radius\s*:\s*50%/);
	});

	test("sits unboxed on the panel with dark off dots", () => {
		const wrap = cssRule(".master-wrap");
		expect(wrap).toMatch(/display\s*:\s*flex/);
		expect(wrap).toMatch(/align-items\s*:\s*center/);
		expect(wrap).toMatch(/justify-content\s*:\s*center/);
		expect(wrap).toMatch(/background\s*:\s*transparent/);
		expect(wrap).not.toMatch(/box-shadow\s*:/);
		const dot = cssRule(".matrix i");
		expect(dot).toMatch(/#7f7d77/);
		expect(dot).toMatch(/inset/);
	});
});

describe("volume matrix fill", () => {
	test("lights round(volume / 100 * 40) dots bottom-up", () => {
		expect(litDotCount(0)).toBe(0);
		expect(litDotCount(50)).toBe(20);
		expect(litDotCount(70)).toBe(28);
		expect(litDotCount(100)).toBe(40);
		const app = readApp();
		expect(app).toMatch(/VOLUME_ROWS\s*-\s*1/);
		expect(app).toMatch(/pos\s*<\s*lit/);
	});

	test("glows lit dots emerald with soft bloom", () => {
		const lit = cssRule(".matrix i.lit");
		expect(lit).toMatch(/#2fffc4/);
		expect(lit).toMatch(/0\s*0\s*10px\s*#2fffc4/);
		expect(lit).toMatch(/0\s*0\s*3px\s*#2fffc4/);
		expect(lit).not.toMatch(/gradient/);
		expect(lit).not.toMatch(/animation/);
		expect(lit).not.toMatch(/blink/);
	});
});

describe("volume matrix interaction", () => {
	test("keeps vertical master-volume semantics with visible focus", () => {
		const app = readApp();
		expect(app).toMatch(/role="slider"/);
		expect(app).toMatch(/aria-label="Master volume"/);
		expect(app).toMatch(/aria-orientation="vertical"/);
		expect(app).toMatch(/aria-valuemin/);
		expect(app).toMatch(/aria-valuemax/);
		expect(app).toMatch(/aria-valuenow/);
		expect(app).toMatch(/tabIndex=\{0\}/);
		expect(app).toMatch(/changeVolume/);
		const focus = cssRule(".matrix:focus-visible");
		expect(focus).toMatch(/outline/);
		expect(focus).toMatch(/#2fffc4/);
	});

	test("maps pointer across both axes and the top edge to 100", () => {
		expect(volumeFromFractions(0.5, 0)).toBe(100);
		expect(volumeFromFractions(0, 1)).toBe(0);
		expect(volumeFromFractions(0.125, 0.95)).toBe(3);
		expect(volumeFromFractions(0.375, 0.95)).toBe(5);
		const app = readApp();
		expect(app).toMatch(/onPointerDown/);
		expect(app).toMatch(/onPointerMove/);
		expect(app).toMatch(/getBoundingClientRect/);
		expect(app).toMatch(/clientX/);
		expect(app).toMatch(/clientY/);
	});

	test("steps with arrows and jumps with Home and End", () => {
		expect(volumeStep()).toBe(3);
		expect(clampVolume(101)).toBe(100);
		expect(clampVolume(-1)).toBe(0);
		const app = readApp();
		expect(app).toMatch(/ArrowUp/);
		expect(app).toMatch(/ArrowDown/);
		expect(app).toMatch(/ArrowLeft/);
		expect(app).toMatch(/ArrowRight/);
		expect(app).toMatch(/Home/);
		expect(app).toMatch(/End/);
	});
});

describe("retired slider", () => {
	test("has no rotated input or Suzhou readout", () => {
		const css = readCss();
		expect(css).not.toMatch(/rotate\(\s*-90deg\s*\)/);
		expect(css).not.toMatch(/\.master\s*\{/);
		expect(css).not.toContain(".master-readout");
		const app = readApp();
		expect(app).not.toContain("master-readout");
		expect(app).not.toContain("toSuzhou");
		expect(app).not.toContain("SUZHOU");
		expect(app).not.toContain('type="range"');
	});
});

function readApp(): string {
	return readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
}

function readCss(): string {
	return readFileSync(new URL("./App.css", import.meta.url), "utf8");
}

function cssRule(selector: string): string {
	const css = readCss();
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
