import * as Tone from "tone";
import { basePath, SAMPLE_MAPS, type SampleInstrument } from "./samples";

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

async function loadSampler(
	instrument: SampleInstrument,
): Promise<Tone.Sampler> {
	const config = SAMPLER_CONFIGS[instrument];
	const sampler = await new Promise<Tone.Sampler>((resolve, reject) => {
		let created!: Tone.Sampler;
		created = new Tone.Sampler({
			attack: config.attack,
			baseUrl: basePath(instrument),
			onerror: (error: Error) => {
				reject(error);
			},
			onload: () => {
				resolve(created);
			},
			release: config.release,
			urls: SAMPLE_MAPS[instrument],
			volume: config.volume,
		});
	});
	return sampler;
}

const SAMPLER_CONFIGS: Record<
	SampleInstrument,
	{ attack: number; release: number; volume: number }
> = {
	bass: { attack: 0, release: 0.5, volume: -8 },
	piano: { attack: 0, release: 1, volume: -10 },
	trumpet: { attack: 0, release: 1, volume: -12 },
	violin: { attack: 0, release: 1, volume: -10 },
};

const cache: Record<SampleInstrument, Promise<Tone.Sampler> | null> = {
	bass: null,
	piano: null,
	trumpet: null,
	violin: null,
};
