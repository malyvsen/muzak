import * as Tone from "tone";
import { type Genre, type GenreId, genreById } from "./genres";
import {
	LOOP_BEATS,
	type MusicEvent,
	mulberry32,
	orderEventsByTime,
	patternForGenre,
	type Rng,
} from "./patterns";
import { ensureAllSamplers, ensureSampler } from "./samplerCache";

// Long enough for sampler releases (≤1 s) and the 4 s ambient pad release
// to ring out; anything left after that is inaudible reverb tail.
export const RETIRED_TAIL_MS = 5000;

export class Engine {
	private analysers: {
		fft: Tone.Analyser;
		waveform: Tone.Analyser;
	} | null = null;
	private generation = 0;
	private genreId: GenreId = "ambient";
	private loop: Tone.Loop | null = null;
	private master: Tone.Gain | null = null;
	private playing = false;
	private retired: RetiredVoices[] = [];
	private reverb: Tone.Reverb | null = null;
	private rng: Rng = mulberry32((Math.random() * 2 ** 31) | 0);
	private transportRunning = false;
	private voices: VoiceSet | null = null;
	private volume = 70;

	async start(): Promise<void> {
		let generation = 0;
		try {
			await Tone.start();
			// The engine's current genre is the single source of truth:
			// selections made while stopped (or mid-load) are already here.
			this.ensureGraph();
			// Warm every sampler before claiming the generation so switches
			// landing mid-preload only retune the pending start; later
			// genre builds then resolve from cache.
			await ensureAllSamplers();
			this.playing = true;
			// Claim the generation after Tone.start resolves, so a setGenre
			// landing before that only retunes the pending start.
			this.generation += 1;
			generation = this.generation;
			await this.rebuild(generation);
		} catch (error) {
			// A newer start or genre switch already superseded this one;
			// only clear the flag when nothing newer is in flight.
			if (generation === this.generation) {
				this.playing = false;
			}
			console.error("Failed to start playback", error);
			throw error;
		}
	}

	stop(): void {
		try {
			this.playing = false;
			this.generation += 1;
			this.transportRunning = false;
			this.stopLoopScheduling();
			this.disposeCurrentVoices();
			this.flushRetired();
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
			// Switching while stopped only retunes the next start; samplers
			// are already warm from start, so playing switches resolve fast.
			if (!this.playing) {
				return;
			}
			this.generation += 1;
			// Stop old scheduling synchronously so the switch feels instant;
			// already-sounding notes ring out through the retired voices.
			// Slice scheduling leaves at most one beat prescheduled.
			this.stopLoopScheduling();
			this.retireCurrentVoices();
			await this.rebuild(this.generation);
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

	getSampleRate(): number {
		try {
			return Tone.getContext().sampleRate;
		} catch {
			return 48000;
		}
	}

	getGenreId(): GenreId {
		return this.genreId;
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

	private async rebuild(generation: number): Promise<void> {
		const genre = genreById(this.genreId);
		// Prepare off to the side so a stale commit disposes what it built
		// instead of installing.
		const prepared = await this.prepareGenre(genre);
		if (generation !== this.generation || !this.playing) {
			prepared.dispose();
			return;
		}
		this.installPrepared(prepared);
	}

	private async prepareGenre(genre: Genre): Promise<PreparedGenre> {
		const master = this.master;
		const reverb = this.reverb;
		if (master === null || reverb === null) {
			throw new Error("Audio graph not ready");
		}
		const spb = 60 / genre.bpm;
		let voices: VoiceSet;
		switch (genre.id) {
			case "sonatina": {
				const [piano, violin] = await Promise.all([
					ensureSampler("piano"),
					ensureSampler("violin"),
				]);
				voices = buildSonatina(master, reverb, spb, { piano, violin });
				break;
			}
			case "nocturne": {
				const piano = await ensureSampler("piano");
				voices = buildPiano(master, reverb, spb, piano);
				break;
			}
			case "jazz": {
				const [piano, bass, trumpet] = await Promise.all([
					ensureSampler("piano"),
					ensureSampler("bass"),
					ensureSampler("trumpet"),
				]);
				voices = buildJazz(master, reverb, spb, {
					bass,
					piano,
					trumpet,
				});
				break;
			}
			case "ambient": {
				voices = buildAmbient(master, reverb, spb);
				break;
			}
			case "techno": {
				voices = buildTechno(master, reverb, spb);
				break;
			}
			case "pop": {
				const [cello, piano, violin] = await Promise.all([
					ensureSampler("cello"),
					ensureSampler("piano"),
					ensureSampler("violin"),
				]);
				voices = buildPop(master, reverb, spb, { cello, piano, violin });
				break;
			}
			default: {
				const exhaustive: never = genre.id;
				throw new Error(`Unknown genre: ${String(exhaustive)}`);
			}
		}
		const cycleBeats = LOOP_BEATS[genre.id];
		let slice = 0;
		let cyclePattern: MusicEvent[] = [];
		let cycleStartTime = 0;
		const loop = new Tone.Loop((time) => {
			if (slice === 0) {
				cyclePattern = patternForGenre(genre.id)(this.rng);
				cycleStartTime = time;
			}
			const sliceEvents = cyclePattern.filter(
				(event) => event.time >= slice && event.time < slice + 1,
			);
			dispatchEvents(voices, sliceEvents, cycleStartTime, spb);
			slice = (slice + 1) % cycleBeats;
		}, SLICE_INTERVAL);
		return {
			bpm: genre.bpm,
			dispose: () => {
				loop.dispose();
				voices.dispose();
			},
			loop,
			voices,
		};
	}

	private installPrepared(prepared: PreparedGenre): void {
		const transport = Tone.getTransport();
		// A racing start may have installed first; clear it so only the
		// latest install survives. Switch/stop paths already detached, so
		// this is usually a no-op.
		this.stopLoopScheduling();
		this.disposeCurrentVoices();
		this.voices = prepared.voices;
		this.loop = prepared.loop;
		transport.bpm.value = prepared.bpm;
		if (this.transportRunning) {
			// Join the running transport instead of a stale 0 so switches
			// neither gap nor overlap the previous loop's tail.
			this.loop.start();
		} else {
			this.loop.start(0);
			transport.start();
			this.transportRunning = true;
		}
	}

	private stopLoopScheduling(): void {
		this.loop?.stop();
		this.loop?.dispose();
		this.loop = null;
	}

	private disposeCurrentVoices(): void {
		this.voices?.dispose();
		this.voices = null;
	}

	private retireCurrentVoices(): void {
		const voices = this.voices;
		this.voices = null;
		if (voices === null) {
			return;
		}
		const timeout = setTimeout(() => {
			voices.dispose();
			this.retired = this.retired.filter((entry) => entry.voices !== voices);
		}, RETIRED_TAIL_MS);
		this.retired.push({ timeout, voices });
	}

	private flushRetired(): void {
		for (const entry of this.retired) {
			clearTimeout(entry.timeout);
			entry.voices.dispose();
		}
		this.retired = [];
	}
}

export function volumeToDb(value: number): number {
	const clamped = Math.min(100, Math.max(0, value));
	return clamped <= 0 ? -Infinity : Tone.gainToDb(clamped / 100);
}

// One-beat slices in musical time so the period survives BPM switches: a
// seconds-based interval would freeze the period of whatever BPM was active
// at build time.
const SLICE_INTERVAL = "4n";

// The single choke point for note scheduling: the Loop callback is the
// only caller of VoiceSet.trigger, and it goes through here.
export function dispatchEvents(
	voices: VoiceSet,
	events: readonly MusicEvent[],
	baseTime: number,
	spb: number,
): void {
	for (const event of orderEventsByTime(events)) {
		voices.trigger(event, baseTime + event.time * spb);
	}
}

export interface VoiceSet {
	dispose(): void;
	trigger(event: MusicEvent, time: number): void;
}

interface PreparedGenre {
	bpm: number;
	dispose(): void;
	loop: Tone.Loop;
	voices: VoiceSet;
}

interface RetiredVoices {
	timeout: ReturnType<typeof setTimeout>;
	voices: VoiceSet;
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
	source: Triggerable,
	midi: number,
	beats: number,
	spb: number,
	time: number,
	velocity: number,
): void {
	source.triggerAttackRelease(
		Tone.Frequency(midi, "midi").toNote(),
		beats * spb,
		time,
		velocity,
	);
}

// Monophonic Tone voices throw on shared start times; track the last time
// here so a chord routed to one fails fast with the voice name attached.
function monoVoice(voice: string): (time: number, play: () => void) => void {
	let last = -Infinity;
	return (time, play) => {
		if (!(time > last)) {
			throw new Error(
				`Mono voice ${voice} received non-increasing time (${String(time)} <= ${String(last)})`,
			);
		}
		last = time;
		play();
	};
}

export function buildPiano(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	piano: Tone.Sampler,
): VoiceSet {
	// Per-generation trim keeps the shared piano's connections isolated:
	// disposing one generation disconnects only its own trim.
	const trim = new Tone.Gain(Tone.dbToGain(0));
	piano.connect(trim);
	trim.connect(master);
	trim.connect(reverb);
	const bassMono = monoVoice("bass");
	return {
		dispose: () => {
			piano.disconnect(trim);
			trim.dispose();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			if (event.voice === "bass") {
				bassMono(time, () =>
					triggerTone(
						piano,
						event.midi,
						event.duration,
						spb,
						time,
						event.velocity,
					),
				);
				return;
			}
			triggerTone(piano, event.midi, event.duration, spb, time, event.velocity);
		},
	};
}

export function buildSonatina(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	samplers: { piano: Tone.Sampler; violin: Tone.Sampler },
): VoiceSet {
	const { piano, violin } = samplers;
	// Constant Alberti eighths would mask the lead, so the piano runs
	// through a trim while the violin stays direct.
	const trim = new Tone.Gain(Tone.dbToGain(-5));
	piano.connect(trim);
	trim.connect(master);
	trim.connect(reverb);
	violin.connect(master);
	violin.connect(reverb);
	const bassMono = monoVoice("bass");
	return {
		dispose: () => {
			piano.disconnect(trim);
			trim.dispose();
			violin.disconnect(master);
			violin.disconnect(reverb);
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			if (event.voice === "bass") {
				bassMono(time, () =>
					triggerTone(
						piano,
						event.midi,
						event.duration,
						spb,
						time,
						event.velocity,
					),
				);
				return;
			}
			triggerTone(
				violin,
				event.midi,
				event.duration,
				spb,
				time,
				event.velocity,
			);
		},
	};
}

export function buildJazz(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	samplers: { bass: Tone.Sampler; piano: Tone.Sampler; trumpet: Tone.Sampler },
): VoiceSet {
	const { bass, piano, trumpet } = samplers;
	// Comp stabs would mask the horn, so the shared piano runs through a
	// trim; bass and trumpet stay direct on their own samplers.
	const trim = new Tone.Gain(Tone.dbToGain(-2));
	piano.connect(trim);
	trim.connect(master);
	trim.connect(reverb);
	bass.connect(master);
	trumpet.connect(master);
	trumpet.connect(reverb);
	const bassMono = monoVoice("bass");
	const trumpetMono = monoVoice("trumpet");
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
				bassMono(time, () =>
					triggerTone(
						bass,
						event.midi,
						event.duration,
						spb,
						time,
						event.velocity,
					),
				);
				return;
			}
			if (event.voice === "trumpet") {
				trumpetMono(time, () =>
					triggerTone(
						trumpet,
						event.midi,
						event.duration,
						spb,
						time,
						event.velocity,
					),
				);
				return;
			}
			triggerTone(piano, event.midi, event.duration, spb, time, event.velocity);
		},
	};
}

export function buildPop(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
	samplers: { cello: Tone.Sampler; piano: Tone.Sampler; violin: Tone.Sampler },
): VoiceSet {
	const { cello, piano, violin } = samplers;
	// Comp stabs would mask the violin, so the shared piano runs through
	// a trim; cello and violin stay direct on their own samplers.
	const trim = new Tone.Gain(Tone.dbToGain(-5));
	piano.connect(trim);
	trim.connect(master);
	trim.connect(reverb);
	cello.connect(master);
	violin.connect(master);
	violin.connect(reverb);
	// Soft electronic groove under the classical voices, quieter than techno.
	const kick = new Tone.MembraneSynth({
		envelope: { attack: 0.001, decay: 0.3, sustain: 0.1, release: 0.4 },
		octaves: 6,
		pitchDecay: 0.02,
		volume: -12,
	});
	const hat = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.03, sustain: 0 },
		noise: { type: "white" },
		volume: -24,
	});
	const clap = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.15, sustain: 0 },
		noise: { type: "white" },
		volume: -18,
	});
	const clapFilter = new Tone.Filter(1800, "bandpass");
	kick.connect(master);
	hat.connect(master);
	clap.connect(clapFilter);
	clapFilter.connect(master);
	clapFilter.connect(reverb);
	const bassMono = monoVoice("bass");
	const kickMono = monoVoice("kick");
	const hatMono = monoVoice("hat");
	const clapMono = monoVoice("clap");
	return {
		dispose: () => {
			piano.disconnect(trim);
			trim.dispose();
			cello.disconnect(master);
			violin.disconnect(master);
			violin.disconnect(reverb);
			kick.dispose();
			hat.dispose();
			clap.dispose();
			clapFilter.dispose();
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				if (event.voice === "bass") {
					bassMono(time, () =>
						triggerTone(
							cello,
							event.midi,
							event.duration,
							spb,
							time,
							event.velocity,
						),
					);
					return;
				}
				if (event.voice === "pad") {
					triggerTone(
						piano,
						event.midi,
						event.duration,
						spb,
						time,
						event.velocity,
					);
					return;
				}
				triggerTone(
					violin,
					event.midi,
					event.duration,
					spb,
					time,
					event.velocity,
				);
				return;
			}
			if (event.kind === "kick") {
				kickMono(time, () =>
					kick.triggerAttackRelease("C1", 0.4, time, event.velocity),
				);
				return;
			}
			if (event.kind === "hat") {
				hatMono(time, () =>
					hat.triggerAttackRelease("16n", time, event.velocity),
				);
				return;
			}
			clapMono(time, () =>
				clap.triggerAttackRelease("16n", time, event.velocity),
			);
		},
	};
}

export function buildAmbient(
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

export function buildTechno(
	master: Tone.Gain,
	reverb: Tone.Reverb,
	spb: number,
): VoiceSet {
	const bass = new Tone.MonoSynth({
		envelope: { attack: 0.005, decay: 0.15, sustain: 0.4, release: 0.2 },
		filter: { Q: 4, rolloff: -24, type: "lowpass" },
		filterEnvelope: { attack: 0.005, decay: 0.1, sustain: 0.3, release: 0.2 },
		oscillator: { type: "sawtooth" },
		volume: -12,
	});
	// Stabs are three-note chords sharing one time; a monophonic Synth would
	// throw its strictly-greater start-time assert on the second note.
	const stab = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 0.005, decay: 0.12, sustain: 0, release: 0.1 },
		oscillator: { type: "square" },
		volume: -14,
	});
	const kick = new Tone.MembraneSynth({
		envelope: { attack: 0.001, decay: 0.3, sustain: 0.1, release: 0.4 },
		octaves: 6,
		pitchDecay: 0.02,
		volume: -8,
	});
	const hat = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.03, sustain: 0 },
		noise: { type: "white" },
		volume: -20,
	});
	const clap = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.15, sustain: 0 },
		noise: { type: "white" },
		volume: -14,
	});
	const clapFilter = new Tone.Filter(1800, "bandpass");
	bass.connect(master);
	stab.connect(master);
	stab.connect(reverb);
	kick.connect(master);
	hat.connect(master);
	clap.connect(clapFilter);
	clapFilter.connect(master);
	clapFilter.connect(reverb);
	const bassMono = monoVoice("bass");
	const kickMono = monoVoice("kick");
	const hatMono = monoVoice("hat");
	const clapMono = monoVoice("clap");
	return {
		dispose: () => {
			bass.dispose();
			stab.dispose();
			kick.dispose();
			hat.dispose();
			clap.dispose();
			clapFilter.dispose();
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				if (event.voice === "bass") {
					bassMono(time, () =>
						triggerTone(
							bass,
							event.midi,
							event.duration,
							spb,
							time,
							event.velocity,
						),
					);
					return;
				}
				triggerTone(
					stab,
					event.midi,
					event.duration,
					spb,
					time,
					event.velocity,
				);
				return;
			}
			if (event.kind === "kick") {
				kickMono(time, () =>
					kick.triggerAttackRelease("C1", 0.4, time, event.velocity),
				);
				return;
			}
			if (event.kind === "hat") {
				hatMono(time, () =>
					hat.triggerAttackRelease("16n", time, event.velocity),
				);
				return;
			}
			clapMono(time, () =>
				clap.triggerAttackRelease("16n", time, event.velocity),
			);
		},
	};
}
