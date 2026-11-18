import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	ensureBass,
	ensurePiano,
	ensureTrumpet,
	resetSamplerCache,
} from "./samplers";
import { BASS_MAP, basePath, PIANO_MAP, TRUMPET_MAP } from "./samples";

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

function settleAll(): void {
	for (const sampler of constructed) {
		sampler.settle();
	}
}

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
		settleAll();
		await expect(pending).resolves.toBeDefined();
	});

	test("shares one load across concurrent callers", async () => {
		const first = ensurePiano();
		const second = ensurePiano();
		expect(first).toBe(second);
		expect(constructed).toHaveLength(1);
		settleAll();
		await expect(first).resolves.toBe(await second);
	});

	test("reuses the sampler across rebuilds", async () => {
		const first = ensurePiano();
		settleAll();
		const sampler = await first;
		await expect(ensurePiano()).resolves.toBe(sampler);
		expect(constructed).toHaveLength(1);
	});

	test("retries the load after a failure", async () => {
		const first = ensurePiano();
		const assertion = expect(first).rejects.toThrow("offline");
		constructed[0]?.fail(new Error("offline"));
		await assertion;
		const second = ensurePiano();
		expect(constructed).toHaveLength(2);
		settleAll();
		await expect(second).resolves.toBeDefined();
	});
});

describe("ensureBass", () => {
	test("loads the bass manifest from the bundled samples folder", async () => {
		const pending = ensureBass();
		expect(constructed).toHaveLength(1);
		expect(constructed[0]?.opts).toMatchObject({
			attack: 0,
			baseUrl: basePath("bass"),
			release: 0.5,
			urls: BASS_MAP,
			volume: -8,
		});
		settleAll();
		await expect(pending).resolves.toBeDefined();
	});

	test("shares one load across concurrent callers and rebuilds", async () => {
		const first = ensureBass();
		expect(ensureBass()).toBe(first);
		settleAll();
		const sampler = await first;
		await expect(ensureBass()).resolves.toBe(sampler);
		expect(constructed).toHaveLength(1);
	});

	test("retries the load after a failure", async () => {
		const first = ensureBass();
		const assertion = expect(first).rejects.toThrow("offline");
		constructed[0]?.fail(new Error("offline"));
		await assertion;
		const second = ensureBass();
		expect(constructed).toHaveLength(2);
		settleAll();
		await expect(second).resolves.toBeDefined();
	});
});

describe("ensureTrumpet", () => {
	test("loads the trumpet manifest from the bundled samples folder", async () => {
		const pending = ensureTrumpet();
		expect(constructed).toHaveLength(1);
		expect(constructed[0]?.opts).toMatchObject({
			attack: 0,
			baseUrl: basePath("trumpet"),
			release: 1,
			urls: TRUMPET_MAP,
			volume: -12,
		});
		settleAll();
		await expect(pending).resolves.toBeDefined();
	});

	test("shares one load across concurrent callers and rebuilds", async () => {
		const first = ensureTrumpet();
		expect(ensureTrumpet()).toBe(first);
		settleAll();
		const sampler = await first;
		await expect(ensureTrumpet()).resolves.toBe(sampler);
		expect(constructed).toHaveLength(1);
	});

	test("retries the load after a failure", async () => {
		const first = ensureTrumpet();
		const assertion = expect(first).rejects.toThrow("offline");
		constructed[0]?.fail(new Error("offline"));
		await assertion;
		const second = ensureTrumpet();
		expect(constructed).toHaveLength(2);
		settleAll();
		await expect(second).resolves.toBeDefined();
	});
});

describe("sampler cache", () => {
	test("each instrument loads exactly once", async () => {
		const pending = [ensurePiano(), ensureBass(), ensureTrumpet()];
		expect(constructed).toHaveLength(3);
		settleAll();
		const [piano, bass, trumpet] = await Promise.all(pending);
		expect(new Set([piano, bass, trumpet]).size).toBe(3);
	});
});
