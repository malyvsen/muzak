import * as Tone from "tone";
import { type Genre, type GenreId, genreById } from "./genres";
import {
	LOOP_BEATS,
	type MusicEvent,
	mulberry32,
	patternForGenre,
	type Rng,
} from "./patterns";

export function volumeToDb(value: number): number {
	const clamped = Math.min(100, Math.max(0, value));
	return clamped <= 0 ? -Infinity : Tone.gainToDb(clamped / 100);
}

export class Engine {
	private fft: Tone.Analyser | null = null;
	private genreId: GenreId = "ambient";
	private loop: Tone.Loop | null = null;
	private master: Tone.Gain | null = null;
	private playing = false;
	private reverb: Tone.Reverb | null = null;
	private rng: Rng = mulberry32((Math.random() * 2 ** 31) | 0);
	private voices: VoiceSet | null = null;
	private volume = 70;
	private waveform: Tone.Analyser | null = null;

	async start(id: GenreId): Promise<void> {
		try {
			await Tone.start();
			this.genreId = genreById(id).id;
			this.ensureGraph();
			this.playing = true;
			this.rebuild();
			Tone.getTransport().start();
		} catch (error) {
			console.error("Failed to start playback", error);
		}
	}

	stop(): void {
		try {
			this.playing = false;
			this.loop?.stop();
			this.loop?.dispose();
			this.loop = null;
			this.voices?.dispose();
			this.voices = null;
			const transport = Tone.getTransport();
			transport.stop();
			transport.cancel(0);
		} catch (error) {
			console.error("Failed to stop playback", error);
		}
	}

	setGenre(id: GenreId): void {
		try {
			this.genreId = genreById(id).id;
			if (this.master === null) {
				return;
			}
			this.rebuild();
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
		if (this.fft === null || this.waveform === null) {
			return null;
		}
		return { fft: this.fft, waveform: this.waveform };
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
		this.fft = fft;
		this.waveform = waveform;
	}

	private rebuild(): void {
		const genre = genreById(this.genreId);
		this.loop?.stop();
		this.loop?.dispose();
		this.loop = null;
		this.voices?.dispose();
		this.voices = null;
		Tone.getTransport().bpm.value = genre.bpm;
		const master = this.master;
		const reverb = this.reverb;
		if (master === null || reverb === null) {
			return;
		}
		const spb = 60 / genre.bpm;
		const voices = buildVoices(genre, master, reverb, spb);
		this.voices = voices;
		this.loop = new Tone.Loop((time) => {
			const pattern = patternForGenre(genre.id)(this.rng);
			for (const event of pattern) {
				voices.trigger(event, time + event.time * spb);
			}
		}, LOOP_BEATS[genre.id] * spb);
		if (this.playing) {
			this.loop.start(0);
		}
	}
}

interface VoiceSet {
	dispose(): void;
	trigger(event: MusicEvent, time: number): void;
}

function buildVoices(
	genre: Genre,
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	switch (genre.id) {
		case "classical":
			return buildClassical(master, reverb, spb);
		case "jazz":
			return buildJazz(master, reverb, spb);
		case "ambient":
			return buildAmbient(master, reverb, spb);
		case "techno":
			return buildTechno(master, reverb, spb);
		default: {
			const exhaustive: never = genre.id;
			throw new Error(`Unknown genre: ${String(exhaustive)}`);
		}
	}
}

function buildClassical(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	const lead = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 0.02, decay: 0.3, sustain: 0.4, release: 1.2 },
		oscillator: { type: "triangle" },
		volume: -10,
	});
	lead.connect(master);
	lead.connect(reverb);
	return {
		dispose: () => {
			lead.dispose();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			lead.triggerAttackRelease(
				Tone.Frequency(event.midi, "midi").toNote(),
				event.duration * spb,
				time,
				event.velocity,
			);
		},
	};
}

function buildJazz(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	const lead = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.8 },
		oscillator: { type: "triangle" },
		volume: -12,
	});
	const bass = new Tone.MonoSynth({
		envelope: { attack: 0.01, decay: 0.25, sustain: 0.5, release: 0.3 },
		oscillator: { type: "sine" },
		volume: -8,
	});
	lead.connect(master);
	lead.connect(reverb);
	bass.connect(master);
	return {
		dispose: () => {
			lead.dispose();
			bass.dispose();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			const note = Tone.Frequency(event.midi, "midi").toNote();
			if (event.voice === "bass") {
				bass.triggerAttackRelease(
					note,
					event.duration * spb,
					time,
					event.velocity,
				);
			} else {
				lead.triggerAttackRelease(
					note,
					event.duration * spb,
					time,
					event.velocity,
				);
			}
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
			synth.triggerAttackRelease(
				Tone.Frequency(event.midi, "midi").toNote(),
				event.duration * spb,
				time,
				event.velocity,
			);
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
				const note = Tone.Frequency(event.midi, "midi").toNote();
				const synth = event.voice === "bass" ? bass : stab;
				synth.triggerAttackRelease(
					note,
					event.duration * spb,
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
