import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

describe("master volume", () => {
	test("increases upwards", () => {
		const rule = cssRule(".master");
		expect(rule).toMatch(/rotate\(\s*-90deg\s*\)/);
		expect(rule).not.toMatch(/(?:^|[;{])\s*writing-mode\s*:/m);
		expect(rule).not.toMatch(/(?:^|[;{])\s*direction\s*:/m);
	});

	test("sits on the rail axis", () => {
		const wrap = cssRule(".master-wrap");
		expect(wrap).toMatch(/display\s*:\s*flex/);
		expect(wrap).toMatch(/align-items\s*:\s*center/);
		expect(wrap).toMatch(/justify-content\s*:\s*center/);
		expect(cssRule(".master")).toMatch(/(?:^|;)\s*margin\s*:\s*0\s*(?:;|$)/m);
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
