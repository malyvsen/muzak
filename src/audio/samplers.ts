import * as Tone from "tone";
import type { SampleInstrument, SampleMap } from "./samples";
import { BASS_MAP, basePath, PIANO_MAP, TRUMPET_MAP } from "./samples";

let piano: Promise<Tone.Sampler> | null = null;
let bass: Promise<Tone.Sampler> | null = null;
let trumpet: Promise<Tone.Sampler> | null = null;

export function ensurePiano(): Promise<Tone.Sampler> {
	if (piano === null) {
		piano = loadSampler("piano", PIANO_MAP, {
			attack: 0,
			release: 1,
			volume: -10,
		}).catch(
			resetOnFailure(() => {
				piano = null;
			}),
		);
	}
	return piano;
}

export function ensureBass(): Promise<Tone.Sampler> {
	if (bass === null) {
		bass = loadSampler("bass", BASS_MAP, {
			attack: 0,
			release: 0.5,
			volume: -8,
		}).catch(
			resetOnFailure(() => {
				bass = null;
			}),
		);
	}
	return bass;
}

export function ensureTrumpet(): Promise<Tone.Sampler> {
	if (trumpet === null) {
		trumpet = loadSampler("trumpet", TRUMPET_MAP, {
			attack: 0,
			release: 1,
			volume: -12,
		}).catch(
			resetOnFailure(() => {
				trumpet = null;
			}),
		);
	}
	return trumpet;
}

export function resetSamplerCache(): void {
	piano = null;
	bass = null;
	trumpet = null;
}

interface SamplerOptions {
	attack: number;
	release: number;
	volume: number;
}

async function loadSampler(
	instrument: SampleInstrument,
	map: SampleMap,
	options: SamplerOptions,
): Promise<Tone.Sampler> {
	const sampler = new Tone.Sampler({
		attack: options.attack,
		baseUrl: basePath(instrument),
		release: options.release,
		urls: map,
		volume: options.volume,
	});
	await sampler.loaded;
	return sampler;
}

function resetOnFailure(reset: () => void) {
	return (error: unknown): never => {
		reset();
		throw error;
	};
}
