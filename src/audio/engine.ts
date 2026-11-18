import * as Tone from "tone";
import { type GenreId, genreById } from "./genres";
import {
	LOOP_BEATS,
	type MusicEvent,
	mulberry32,
	patternForGenre,
	type Rng,
	type ToneEvent,
} from "./patterns";
import { ensureBass, ensurePiano, ensureTrumpet } from "./samplers";

export class Engine {
	private analysers: {
		fft: Tone.Analyser;
		waveform: Tone.Analyser;
	} | null = null;
	private genreId: GenreId = "ambient";
	private loop: Tone.Loop | null = null;
	private master: Tone.Gain | null = null;
	private playing = false;
	private reverb: Tone.Reverb | null = null;
	private rng: Rng = mulberry32((Math.random() * 2 ** 31) | 0);
	private voices: VoiceSet | null = null;
	private volume = 70;

	async start(id: GenreId): Promise<void> {
		try {
			await Tone.start();
			this.genreId = genreById(id).id;
			this.ensureGraph();
			// One shared gate for every voice: concurrent start/setGenre calls
			// await the same per-instrument promises, so the loop can never
			// start before all samplers it might need are loaded.
			const [piano, bass, trumpet] = await Promise.all([
				ensurePiano(),
				ensureBass(),
				ensureTrumpet(),
			]);
			this.playing = true;
			this.rebuild(piano, bass, trumpet);
			Tone.getTransport().start();
		} catch (error) {
			console.error("Failed to start playback", error);
			throw error;
		}
	}

	stop(): void {
		try {
			this.playing = false;
			this.clearLoop();
			const transport = Tone.getTransport();
			transport.stop();
			transport.cancel(0);
		} catch (error) {
			console.error("Failed to stop playback", error);
		}
	}

	async setGenre(id: GenreId): Promise<void> {
		try {
			this.genreId = genreById(id).id;
			const [piano, bass, trumpet] = await Promise.all([
				ensurePiano(),
				ensureBass(),
				ensureTrumpet(),
			]);
			this.rebuild(piano, bass, trumpet);
		} catch (error) {
			console.error("Failed to switch genre", error);
		}
	}

	setVolume(value: number): void {
		this.volume = Math.min(100, Math.max(0, value));
		if (this.master !== null) {
			this.master.gain.value = volumeToDb(this.volume);
		}
	}

	getAnalyser(): { fft: Tone.Analyser; waveform: Tone.Analyser } | null {
		return this.analysers;
	}

	private ensureGraph(): void {
		if (this.master !== null) {
			return;
		}
		const master = new Tone.Gain(volumeToDb(this.volume));
		const reverb = new Tone.Reverb({ decay: 6, wet: 1 });
		const fft = new Tone.Analyser("fft", 2048);
		const waveform = new Tone.Analyser("waveform", 1024);
		reverb.connect(master);
		master.fan(fft, waveform, Tone.getDestination());
		this.master = master;
		this.reverb = reverb;
		this.analysers = { fft, waveform };
	}

	private rebuild(
		piano: Tone.Sampler,
		bass: Tone.Sampler,
		trumpet: Tone.Sampler,
	): void {
		const genre = genreById(this.genreId);
		this.clearLoop();
		const master = this.master;
		const reverb = this.reverb;
		if (master === null || reverb === null) {
			return;
		}
		Tone.getTransport().bpm.value = genre.bpm;
		const spb = 60 / genre.bpm;
		const voices = buildVoices(
			genre.id,
			master,
			reverb,
			spb,
			piano,
			bass,
			trumpet,
		);
		this.voices = voices;
		this.loop = new Tone.Loop((time) => {
			const pattern = patternForGenre(genre.id)(this.rng);
			for (const event of [...pattern, ...extraEvents(genre.id, pattern)]) {
				voices.trigger(event, time + event.time * spb);
			}
		}, LOOP_BEATS[genre.id] * spb);
		if (this.playing) {
			this.loop.start(0);
		}
	}

	private clearLoop(): void {
		this.loop?.stop();
		this.loop?.dispose();
		this.loop = null;
		this.voices?.dispose();
		this.voices = null;
	}
}

export function volumeToDb(value: number): number {
	const clamped = Math.min(100, Math.max(0, value));
	return clamped <= 0 ? -Infinity : Tone.gainToDb(clamped / 100);
}

export interface VoiceSet {
	dispose(): void;
	trigger(event: MusicEvent, time: number): void;
}

export function buildVoices(
	id: GenreId,
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	piano: Tone.Sampler,
	bass: Tone.Sampler,
	trumpet: Tone.Sampler,
): VoiceSet {
	switch (id) {
		case "classical":
			return buildClassical(master, reverb, spb, piano);
		case "jazz":
			return buildJazz(master, reverb, spb, piano, bass, trumpet);
		case "ambient":
			return buildAmbient(master, reverb, spb);
		case "techno":
			return buildTechno(master, reverb, spb);
		default: {
			const exhaustive: never = id;
			throw new Error(`Unknown genre: ${String(exhaustive)}`);
		}
	}
}

interface Triggerable {
	triggerAttackRelease(
		note: string,
		duration: number,
		time: number,
		velocity: number,
	): void;
}

function triggerTone(
	synth: Triggerable,
	midi: number,
	beats: number,
	spb: number,
	time: number,
	velocity: number,
): void {
	synth.triggerAttackRelease(
		Tone.Frequency(midi, "midi").toNote(),
		beats * spb,
		time,
		velocity,
	);
}

function buildClassical(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	piano: Tone.Sampler,
): VoiceSet {
	piano.connect(master);
	piano.connect(reverb);
	return {
		dispose: () => {
			piano.disconnect(master);
			piano.disconnect(reverb);
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			triggerTone(piano, event.midi, event.duration, spb, time, event.velocity);
		},
	};
}

export function extraEvents(id: GenreId, pattern: MusicEvent[]): ToneEvent[] {
	return id === "jazz" ? trumpetDoubling(pattern) : [];
}

export function trumpetDoubling(events: MusicEvent[]): ToneEvent[] {
	const tops = new Map<number, ToneEvent>();
	for (const event of events) {
		if (event.kind !== "tone") {
			continue;
		}
		if (event.voice !== "lead") {
			continue;
		}
		const top = tops.get(event.time);
		if (top === undefined || event.midi > top.midi) {
			tops.set(event.time, event);
		}
	}
	return [...tops.values()].map((event) => ({
		duration: event.duration,
		kind: "tone",
		midi: event.midi - 12,
		time: event.time,
		// The trumpet sampler sits at the comp level; back the doubling
		// off so it supports the piano instead of covering it.
		velocity: Math.min(1, event.velocity * 0.9),
		voice: "trumpet",
	}));
}

function buildJazz(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	piano: Tone.Sampler,
	bass: Tone.Sampler,
	trumpet: Tone.Sampler,
): VoiceSet {
	// The shared sampler sits at the classical lead level (-10 dB);
	// trim the comp back to its previous -12 dB without touching velocity.
	const trim = new Tone.Gain(Tone.dbToGain(-2));
	piano.connect(trim);
	trim.connect(master);
	trim.connect(reverb);
	bass.connect(master);
	trumpet.connect(master);
	trumpet.connect(reverb);
	return {
		dispose: () => {
			piano.disconnect(trim);
			trim.dispose();
			bass.disconnect(master);
			trumpet.disconnect(master);
			trumpet.disconnect(reverb);
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			if (event.voice === "bass") {
				triggerTone(
					bass,
					event.midi,
					event.duration,
					spb,
					time,
					event.velocity,
				);
				return;
			}
			if (event.voice === "trumpet") {
				triggerTone(
					trumpet,
					event.midi,
					event.duration,
					spb,
					time,
					event.velocity,
				);
				return;
			}
			triggerTone(piano, event.midi, event.duration, spb, time, event.velocity);
		},
	};
}

function buildAmbient(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	const pad = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 1.5, decay: 1.5, sustain: 0.8, release: 4 },
		oscillator: { type: "sine" },
		volume: -14,
	});
	const lead = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 0.05, decay: 0.5, sustain: 0.3, release: 2 },
		oscillator: { type: "sine" },
		volume: -16,
	});
	pad.connect(master);
	pad.connect(reverb);
	lead.connect(master);
	lead.connect(reverb);
	return {
		dispose: () => {
			pad.dispose();
			lead.dispose();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			const synth = event.voice === "pad" ? pad : lead;
			triggerTone(synth, event.midi, event.duration, spb, time, event.velocity);
		},
	};
}

function buildTechno(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	const bass = new Tone.MonoSynth({
		envelope: { attack: 0.005, decay: 0.15, sustain: 0.4, release: 0.2 },
		filter: { Q: 2, rolloff: -24, type: "lowpass" },
		filterEnvelope: { attack: 0.005, decay: 0.1, sustain: 0.3, release: 0.2 },
		oscillator: { type: "sawtooth" },
		volume: -12,
	});
	const stab = new Tone.Synth({
		envelope: { attack: 0.005, decay: 0.12, sustain: 0, release: 0.1 },
		oscillator: { type: "square" },
		volume: -14,
	});
	const kick = new Tone.MembraneSynth({ volume: -8 });
	const hat = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
		noise: { type: "white" },
		volume: -20,
	});
	bass.connect(master);
	stab.connect(master);
	stab.connect(reverb);
	kick.connect(master);
	hat.connect(master);
	return {
		dispose: () => {
			bass.dispose();
			stab.dispose();
			kick.dispose();
			hat.dispose();
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				const synth = event.voice === "bass" ? bass : stab;
				triggerTone(
					synth,
					event.midi,
					event.duration,
					spb,
					time,
					event.velocity,
				);
				return;
			}
			if (event.kind === "kick") {
				kick.triggerAttackRelease("C1", 0.4, time);
				return;
			}
			hat.triggerAttackRelease("16n", time);
		},
	};
}
