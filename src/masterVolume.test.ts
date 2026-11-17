import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const css = readFileSync(
	join(dirname(fileURLToPath(import.meta.url)), "App.css"),
	"utf8",
);

function masterRule(): string {
	const match = css.match(/\.master\s*\{([^}]*)\}/);
	if (match === null) {
		throw new Error(".master rule not found in App.css");
	}
	return match[1] ?? "";
}

describe("master volume orientation", () => {
	test("uses rotation instead of writing-mode/direction", () => {
		const rule = masterRule();
		expect(rule).toMatch(/rotate\(\s*-90deg\s*\)/);
		expect(rule).not.toMatch(/writing-mode/);
		expect(rule).not.toMatch(/direction/);
	});
});
