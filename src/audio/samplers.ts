import * as Tone from "tone";
import { basePath, PIANO_MAP } from "./samples";

let piano: Promise<Tone.Sampler> | null = null;

export function ensurePiano(): Promise<Tone.Sampler> {
	if (piano === null) {
		piano = loadPiano().catch((error: unknown) => {
			piano = null;
			throw error;
		});
	}
	return piano;
}

export function resetSamplerCache(): void {
	piano = null;
}

async function loadPiano(): Promise<Tone.Sampler> {
	const sampler = new Tone.Sampler({
		attack: 0,
		baseUrl: basePath("piano"),
		release: 1,
		urls: PIANO_MAP,
		volume: -10,
	});
	await sampler.loaded;
	return sampler;
}
