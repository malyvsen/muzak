import { beforeEach, describe, expect, test, vi } from "vitest";
import { ensureSampler, resetSamplerCache } from "./samplerCache";
import { basePath, SAMPLE_MAPS, type SampleInstrument } from "./samples";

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

const EXPECTED_OPTS: Record<
	SampleInstrument,
	{ attack: number; release: number; volume: number }
> = {
	bass: { attack: 0, release: 0.5, volume: -8 },
	piano: { attack: 0, release: 1, volume: -10 },
	trumpet: { attack: 0, release: 1, volume: -12 },
	violin: { attack: 0, release: 1, volume: -10 },
};

const INSTRUMENTS = Object.keys(SAMPLE_MAPS) as SampleInstrument[];

for (const instrument of INSTRUMENTS) {
	describe(`ensureSampler("${instrument}")`, () => {
		test("loads the manifest from the bundled samples folder", async () => {
			const pending = ensureSampler(instrument);
			expect(constructed).toHaveLength(1);
			expect(constructed[0]?.opts).toMatchObject({
				...EXPECTED_OPTS[instrument],
				baseUrl: basePath(instrument),
				urls: SAMPLE_MAPS[instrument],
			});
			settleAll();
			await expect(pending).resolves.toBeDefined();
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
