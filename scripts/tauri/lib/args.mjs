export function requireArgs(count, usage) {
	const args = process.argv.slice(2);
	if (
		args.length !== count ||
		args.some((arg) => arg === undefined || arg === "")
	) {
		throw new Error(usage);
	}
	return args;
}
