import { execFileSync } from "node:child_process";
import { cpSync } from "node:fs";

export function copyDir(src, dest) {
	if (process.platform === "darwin") {
		execFileSync("ditto", [src, dest]);
	} else {
		cpSync(src, dest, { recursive: true });
	}
}
