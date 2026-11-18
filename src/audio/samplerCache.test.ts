import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	ensureAllSamplers,
	ensureSampler,
	resetSamplerCache,
} from "./samplerCache";
import { basePath, SAMPLE_MAPS, type SampleInstrument } from "./samples";

const constructed = vi.hoisted<
	{
		fail: (error: Error) => void;
		opts: Record<string, unknown>;
		settle: () => void;
	}[]
>(() => []);

vi.mock("tone", () => {
	class Sampler {
		loaded = false;
		readonly opts: unknown;
		readonly triggerAttackRelease = vi.fn();
		constructor(opts: Record<string, unknown>) {
			this.opts = opts;
			constructed.push({
				fail: (error: Error) => {
					(opts.onerror as (error: Error) => void)(error);
				},
				opts,
				settle: () => {
					this.loaded = true;
					(opts.onload as () => void)();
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

const EXPECTED_OPTS: Record<
	SampleInstrument,
	{ attack: number; release: number; volume: number }
> = {
	bass: { attack: 0, release: 0.5, volume: -6 },
	cello: { attack: 0, release: 0.5, volume: -8 },
	piano: { attack: 0, release: 1, volume: -10 },
	trumpet: { attack: 0, release: 1, volume: -5 },
	violin: { attack: 0, release: 1, volume: -6 },
};

const INSTRUMENTS = Object.keys(SAMPLE_MAPS) as SampleInstrument[];

for (const instrument of INSTRUMENTS) {
	describe(`ensureSampler("${instrument}")`, () => {
		test("waits for onload with the bundled manifest", async () => {
			const pending = ensureSampler(instrument);
			expect(constructed).toHaveLength(1);
			expect(constructed[0]?.opts).toMatchObject({
				...EXPECTED_OPTS[instrument],
				baseUrl: basePath(instrument),
				urls: SAMPLE_MAPS[instrument],
			});
			expect(typeof constructed[0]?.opts.onload).toBe("function");
			expect(typeof constructed[0]?.opts.onerror).toBe("function");
			let settled = false;
			void pending.then(() => {
				settled = true;
			});
			await Promise.resolve();
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(settled).toBe(false);
			settleAll();
			await expect(pending).resolves.toBeDefined();
			expect(settled).toBe(true);
		});

		test("shares one load across concurrent callers and rebuilds", async () => {
			const first = ensureSampler(instrument);
			expect(ensureSampler(instrument)).toBe(first);
			settleAll();
			const sampler = await first;
			await expect(ensureSampler(instrument)).resolves.toBe(sampler);
			expect(constructed).toHaveLength(1);
		});

		test("retries the load after a failure", async () => {
			const first = ensureSampler(instrument);
			const assertion = expect(first).rejects.toThrow("offline");
			constructed[0]?.fail(new Error("offline"));
			await assertion;
			const second = ensureSampler(instrument);
			expect(constructed).toHaveLength(2);
			settleAll();
			await expect(second).resolves.toBeDefined();
		});
	});
}

describe("sampler cache", () => {
	test("each instrument loads independently", async () => {
		const pending = INSTRUMENTS.map((instrument) => ensureSampler(instrument));
		expect(constructed).toHaveLength(INSTRUMENTS.length);
		settleAll();
		const samplers = await Promise.all(pending);
		expect(new Set(samplers).size).toBe(INSTRUMENTS.length);
	});
});

describe("ensureAllSamplers", () => {
	test("constructs each instrument once", async () => {
		const pending = ensureAllSamplers();
		expect(constructed).toHaveLength(INSTRUMENTS.length);
		settleAll();
		const samplers = await pending;
		expect(samplers).toHaveLength(INSTRUMENTS.length);
		expect(new Set(samplers).size).toBe(INSTRUMENTS.length);
	});

	test("shares the load across concurrent callers", async () => {
		const first = ensureAllSamplers();
		const second = ensureAllSamplers();
		expect(constructed).toHaveLength(INSTRUMENTS.length);
		settleAll();
		const [firstSamplers, secondSamplers] = await Promise.all([first, second]);
		expect(firstSamplers).toHaveLength(INSTRUMENTS.length);
		expect(secondSamplers).toHaveLength(INSTRUMENTS.length);
		expect(new Set([...firstSamplers, ...secondSamplers]).size).toBe(
			INSTRUMENTS.length,
		);
		expect(constructed).toHaveLength(INSTRUMENTS.length);
	});

	test("resolves from cache afterwards", async () => {
		const first = ensureAllSamplers();
		settleAll();
		await first;
		expect(constructed).toHaveLength(INSTRUMENTS.length);
		const second = ensureAllSamplers();
		const samplers = await second;
		expect(samplers).toHaveLength(INSTRUMENTS.length);
		expect(constructed).toHaveLength(INSTRUMENTS.length);
		for (const instrument of INSTRUMENTS) {
			await expect(ensureSampler(instrument)).resolves.toBeDefined();
		}
		expect(constructed).toHaveLength(INSTRUMENTS.length);
	});
});
