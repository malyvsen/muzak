import * as Tone from "tone";
import { basePath, SAMPLE_MAPS, type SampleInstrument } from "./samples";

export function ensureAllSamplers(): Promise<readonly Tone.Sampler[]> {
	const all = Object.keys(SAMPLE_MAPS) as SampleInstrument[];
	return Promise.all(all.map((instrument) => ensureSampler(instrument)));
}

export function ensureSampler(
	instrument: SampleInstrument,
): Promise<Tone.Sampler> {
	const cached = cache[instrument];
	if (cached !== null) {
		return cached;
	}
	const loading = loadSampler(instrument).catch((error: unknown) => {
		cache[instrument] = null;
		throw error;
	});
	cache[instrument] = loading;
	return loading;
}

export function resetSamplerCache(): void {
	for (const instrument of Object.keys(cache) as SampleInstrument[]) {
		cache[instrument] = null;
	}
}

// Tone's `loaded` is a plain boolean, so awaiting it resolves before any
// download finishes; resolve on the `onload` callback instead.
function loadSampler(instrument: SampleInstrument): Promise<Tone.Sampler> {
	const config = SAMPLER_CONFIGS[instrument];
	return new Promise<Tone.Sampler>((resolve, reject) => {
		const sampler = new Tone.Sampler({
			attack: config.attack,
			baseUrl: basePath(instrument),
			onerror: reject,
			onload: () => resolve(sampler),
			release: config.release,
			urls: SAMPLE_MAPS[instrument],
			volume: config.volume,
		});
	});
}

export const SAMPLER_CONFIGS: Record<
	SampleInstrument,
	{ attack: number; release: number; volume: number }
> = {
	bass: { attack: 0, release: 0.5, volume: -6 },
	cello: { attack: 0, release: 0.5, volume: -8 },
	piano: { attack: 0, release: 1, volume: -10 },
	trumpet: { attack: 0, release: 1, volume: -5 },
	violin: { attack: 0, release: 1, volume: -6 },
};

const cache = Object.fromEntries(
	(Object.keys(SAMPLE_MAPS) as SampleInstrument[]).map((instrument) => [
		instrument,
		null,
	]),
) as Record<SampleInstrument, Promise<Tone.Sampler> | null>;
