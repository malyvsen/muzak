import * as Tone from "tone";
import {
	basePath,
	INSTRUMENTS,
	SAMPLE_MAPS,
	SAMPLER_CONFIGS,
	type SampleInstrument,
} from "./samples";

export function ensureAllSamplers(): Promise<readonly Tone.Sampler[]> {
	return Promise.all(
		INSTRUMENTS.map((instrument) => ensureSampler(instrument)),
	);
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
	for (const instrument of INSTRUMENTS) {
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

const cache = Object.fromEntries(
	INSTRUMENTS.map((instrument) => [instrument, null]),
) as Record<SampleInstrument, Promise<Tone.Sampler> | null>;
