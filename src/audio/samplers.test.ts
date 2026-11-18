import { beforeEach, describe, expect, test, vi } from "vitest";
import { ensurePiano, resetSamplerCache } from "./samplers";
import { basePath, PIANO_MAP } from "./samples";

const constructed = vi.hoisted<
	{ fail: (error: unknown) => void; opts: unknown; settle: () => void }[]
>(() => []);

vi.mock("tone", () => {
	class Sampler {
		readonly loaded: Promise<void>;
		readonly opts: unknown;
		readonly triggerAttackRelease = vi.fn();
		private rejectLoaded: (error: unknown) => void = () => {};
		private resolveLoaded: () => void = () => {};
		constructor(opts: unknown) {
			this.opts = opts;
			this.loaded = new Promise<void>((resolve, reject) => {
				this.resolveLoaded = resolve;
				this.rejectLoaded = reject;
			});
			constructed.push({
				fail: (error: unknown) => {
					this.rejectLoaded(error);
				},
				opts,
				settle: () => {
					this.resolveLoaded();
				},
			});
		}
	}
	return { Sampler };
});

beforeEach(() => {
	resetSamplerCache();
	constructed.length = 0;
	vi.clearAllMocks();
});

describe("ensurePiano", () => {
	test("loads the piano manifest from the bundled samples folder", async () => {
		const pending = ensurePiano();
		expect(constructed).toHaveLength(1);
		expect(constructed[0]?.opts).toMatchObject({
			attack: 0,
			baseUrl: basePath("piano"),
			release: 1,
			urls: PIANO_MAP,
			volume: -10,
		});
		constructed[0]?.settle();
		await expect(pending).resolves.toBeDefined();
	});

	test("shares one load across concurrent callers", async () => {
		const first = ensurePiano();
		const second = ensurePiano();
		expect(first).toBe(second);
		expect(constructed).toHaveLength(1);
		constructed[0]?.settle();
		await expect(first).resolves.toBe(await second);
	});

	test("reuses the sampler across rebuilds", async () => {
		const first = ensurePiano();
		constructed[0]?.settle();
		const sampler = await first;
		await expect(ensurePiano()).resolves.toBe(sampler);
		expect(constructed).toHaveLength(1);
	});

	test("retries the load after a failure", async () => {
		const failure = new Error("offline");
		const first = ensurePiano();
		const assertion = expect(first).rejects.toThrow("offline");
		constructed[0]?.fail(failure);
		await assertion;
		const second = ensurePiano();
		expect(constructed).toHaveLength(2);
		constructed[1]?.settle();
		await expect(second).resolves.toBeDefined();
	});
});
