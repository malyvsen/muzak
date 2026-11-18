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

function masterRule(): string {
	const css = readFileSync(new URL("./App.css", import.meta.url), "utf8");
	const match = css.match(/\.master\s*\{([^}]*)\}/);
	if (match === null || match[1] === undefined) {
		throw new Error(".master rule not found in App.css");
	}
	return match[1];
}
