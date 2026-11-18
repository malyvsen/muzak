import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

describe("master volume orientation", () => {
	test("increases upwards", () => {
		const rule = masterRule();
		expect(rule).toMatch(/rotate\(\s*-90deg\s*\)/);
		expect(rule).not.toMatch(/(?:^|[;{])\s*writing-mode\s*:/m);
		expect(rule).not.toMatch(/(?:^|[;{])\s*direction\s*:/m);
	});
});

describe("master volume centering", () => {
	test("track sits on the rail axis", () => {
		const wrap = masterWrapRule();
		expect(wrap).toMatch(/display\s*:\s*flex/);
		expect(wrap).toMatch(/align-items\s*:\s*center/);
		expect(wrap).toMatch(/justify-content\s*:\s*center/);
		expect(masterRule()).toMatch(/(?:^|;)\s*margin\s*:\s*0\s*(?:;|$)/m);
	});
});

function masterRule(): string {
	const css = readFileSync(new URL("./App.css", import.meta.url), "utf8");
	const match = css.match(/\.master\s*\{([^}]*)\}/);
	if (match === null || match[1] === undefined) {
		throw new Error(".master rule not found in App.css");
	}
	return match[1];
}

function masterWrapRule(): string {
	const css = readFileSync(new URL("./App.css", import.meta.url), "utf8");
	const match = css.match(/\.master-wrap\s*\{([^}]*)\}/);
	if (match === null || match[1] === undefined) {
		throw new Error(".master-wrap rule not found in App.css");
	}
	return match[1];
}
