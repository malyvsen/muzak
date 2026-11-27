import { accessSync, constants, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { requireArgs } from "./lib/args.mjs";
import { copyDir } from "./lib/copy.mjs";

const [artifactDir, applicationsDir] = requireArgs(
	2,
	"usage: install-macos.mjs <artifact-dir> <applications-dir>",
);

const apps = findApps(artifactDir);
if (apps.length !== 1) {
	throw new Error(`expected one .app in ${artifactDir}, found ${apps.length}`);
}

accessSync(applicationsDir, constants.W_OK);
const app = apps[0];
const destination = join(applicationsDir, basename(app));
copyDir(app, destination);

function findApps(directory) {
	const apps = [];
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory() && entry.name.endsWith(".app")) {
			apps.push(path);
		} else if (entry.isDirectory()) {
			apps.push(...findApps(path));
		}
	}
	return apps;
}
