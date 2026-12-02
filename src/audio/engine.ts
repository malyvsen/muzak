import * as Tone from "tone";
import {
	type Composition,
	compositionForGenre,
	type MusicEvent,
	orderEventsByTime,
} from "./compositions";
import { type Genre, type GenreId, genreById } from "./genres";
import { ensureAllSamplers, ensureSampler } from "./samplerCache";
import type { SampleInstrument } from "./samples";
import { composeSonatina, SONATINA_DEFAULT_SEED } from "./sonatina/compose";
import {
	buildAmbient,
	buildJazz,
	buildPiano,
	buildPop,
	buildSonatina,
	buildTechno,
	type VoiceContext,
	type VoiceSet,
} from "./voices";

// Retired generations fade fast, then dispose after the tail so releases
// ring out; anything left after that is inaudible reverb tail.
export const SWITCH_FADE_SECONDS = 0.2;
export const RETIRED_TAIL_MS = 500;

// One-beat slices in musical time so the period survives BPM switches: a
// seconds-based interval would freeze the period of whatever BPM was active
// at build time.
const SLICE_INTERVAL = "4n";

// Techno plays one piece once through, then leaves silence for the reverb
// tail plus a short breath before the next freshly composed piece starts.
export const TECHNO_GAP_BEATS = 4;

// One entry per genre: the samplers it needs plus the builder that wires
// them. Adding a GenreId fails compilation until this table grows.
interface GenreVoices {
	build: (
		ctx: VoiceContext,
		samplers: Record<SampleInstrument, Tone.Sampler>,
	) => VoiceSet;
	samplers: readonly SampleInstrument[];
}

const GENRE_VOICES: Record<GenreId, GenreVoices> = {
	ambient: { build: buildAmbient, samplers: [] },
	jazz: {
		build: (ctx, samplers) =>
			buildJazz(ctx, {
				bass: samplers.bass,
				piano: samplers.piano,
				trumpet: samplers.trumpet,
			}),
		samplers: ["bass", "piano", "trumpet"],
	},
	nocturne: {
		build: (ctx, samplers) => buildPiano(ctx, samplers.piano),
		samplers: ["piano"],
	},
	pop: {
		build: (ctx, samplers) =>
			buildPop(ctx, {
				cello: samplers.cello,
				piano: samplers.piano,
				violin: samplers.violin,
			}),
		samplers: ["cello", "piano", "violin"],
	},
	sonatina: {
		build: (ctx, samplers) =>
			buildSonatina(ctx, {
				piano: samplers.piano,
				violin: samplers.violin,
			}),
		samplers: ["piano", "violin"],
	},
	techno: {
		build: (ctx, samplers) =>
			buildTechno(ctx, {
				bass: samplers.bass,
				cello: samplers.cello,
				piano: samplers.piano,
				trumpet: samplers.trumpet,
				violin: samplers.violin,
			}),
		samplers: ["bass", "cello", "piano", "trumpet", "violin"],
	},
};

interface Generation {
	out: Tone.Gain;
	verb: Tone.Gain;
	voices: VoiceSet;
}

interface PreparedGenre extends Generation {
	dispose(): void;
	loop: Tone.Loop;
	tempo: number;
}

interface RetiredVoices extends Generation {
	timeout: ReturnType<typeof setTimeout>;
}

export class Engine {
	private analysers: {
		fft: Tone.Analyser;
		waveform: Tone.Analyser;
	} | null = null;
	private generation = 0;
	private genreId: GenreId = "ambient";
	private installedTempo: number | null = null;
	private live: Generation | null = null;
	private loop: Tone.Loop | null = null;
	private master: Tone.Gain | null = null;
	private playing = false;
	private retired: RetiredVoices[] = [];
	private reverb: Tone.Reverb | null = null;
	private sonatinaSeed = SONATINA_DEFAULT_SEED;
	private transportRunning = false;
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
		this.volume = clampVolume(value);
		if (this.master !== null) {
			this.master.gain.value = volumeToDb(this.volume);
		}
	}

	getAnalyser(): { fft: Tone.Analyser; waveform: Tone.Analyser } | null {
		if (!this.playing) {
			return null;
		}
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

	getTempo(): number {
		// While playing, the installed piece tempo is exact; stopped, the
		// catalog tempo previews what the next start will aim for (frozen
		// genres) or its nominal band (generative ones).
		if (this.playing && this.installedTempo !== null) {
			return this.installedTempo;
		}
		return genreById(this.genreId).bpm;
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
		const first: Composition =
			genre.id === "sonatina"
				? this.nextSonatina()
				: compositionForGenre(genre.id);
		const spb = 60 / first.tempo;
		const out = new Tone.Gain(1);
		const verb = new Tone.Gain(1);
		out.connect(master);
		verb.connect(reverb);
		const ctx = { out, spb, verb };
		const setup = GENRE_VOICES[genre.id];
		let voices: VoiceSet;
		if (setup.samplers.length === 0) {
			// Sampler-less genres build synchronously: no async hop, so a
			// racing start keeps its relative order.
			voices = setup.build(ctx, {} as Record<SampleInstrument, Tone.Sampler>);
		} else {
			const loaded = await Promise.all(
				setup.samplers.map((name) => ensureSampler(name)),
			);
			voices = setup.build(
				ctx,
				Object.fromEntries(
					setup.samplers.map((name, index) => [name, loaded[index]]),
				) as Record<SampleInstrument, Tone.Sampler>,
			);
		}
		if (genre.id === "sonatina") {
			return this.prepareChainedLoop(ctx, voices, out, verb, first, () =>
				this.nextSonatina(),
			);
		}
		if (genre.id === "jazz") {
			return this.prepareChainedLoop(
				ctx,
				voices,
				out,
				verb,
				first,
				() => compositionForGenre("jazz"),
				{ lookaheadBeats: 2 },
			);
		}
		if (genre.id === "techno") {
			return this.prepareTechnoLoop(ctx, voices, out, verb, first);
		}
		let slice = 0;
		let cycleStartTime = 0;
		const loop = new Tone.Loop((time) => {
			if (slice === 0) {
				cycleStartTime = time;
			}
			const sliceEvents = first.events.filter(
				(event) => event.time >= slice && event.time < slice + 1,
			);
			dispatchEvents(voices, sliceEvents, cycleStartTime, spb);
			slice += 1;
			if (slice >= first.beats) {
				slice = 0;
			}
		}, SLICE_INTERVAL);
		return {
			tempo: first.tempo,
			dispose: () => {
				loop.dispose();
				voices.dispose();
				out.dispose();
				verb.dispose();
			},
			loop,
			out,
			verb,
			voices,
		};
	}

	// Endless streams chain freshly composed pieces barline to barline: the
	// next piece is composed once the current one is nearly out (a couple of
	// beats early for jazz, so the heavy compose stays off the barline tick;
	// on the wrap for fixed-tempo streams) and the swap retunes to the new
	// piece's tempo before slices continue without gap or overlap.
	private prepareChainedLoop(
		ctx: VoiceContext,
		voices: VoiceSet,
		out: Tone.Gain,
		verb: Tone.Gain,
		first: Composition,
		composeNext: () => Composition,
		{ lookaheadBeats = 0 }: { lookaheadBeats?: number } = {},
	): PreparedGenre {
		let current = first;
		let next: Composition | null = lookaheadBeats > 0 ? composeNext() : null;
		let slice = 0;
		let cycleStartTime = 0;
		let currentSpb = 60 / current.tempo;
		ctx.spb = currentSpb;
		const loop = new Tone.Loop((time) => {
			if (slice === 0) {
				cycleStartTime = time;
			}
			const sliceEvents = current.events.filter(
				(event) => event.time >= slice && event.time < slice + 1,
			);
			dispatchEvents(voices, sliceEvents, cycleStartTime, currentSpb);
			const remaining = current.beats - (slice + 1);
			if (remaining <= lookaheadBeats && next === null) {
				next = composeNext();
			}
			slice += 1;
			if (slice >= current.beats) {
				if (next === null) {
					next = composeNext();
				}
				current = next;
				next = null;
				slice = 0;
				currentSpb = 60 / current.tempo;
				ctx.spb = currentSpb;
				Tone.getTransport().bpm.value = current.tempo;
			}
		}, SLICE_INTERVAL);
		return {
			tempo: current.tempo,
			dispose: () => {
				loop.dispose();
				voices.dispose();
				out.dispose();
				verb.dispose();
			},
			loop,
			out,
			verb,
			voices,
		};
	}

	// Techno chaining: one long-lived superset generation plays freshly
	// composed pieces back-to-back with an audible ending. Each boundary
	// composes lazily (runtime randomness) and retunes the transport, so
	// duration and tempo fall out of the composition process. Gap slices
	// carry no events: the tail rings and a short breath lands before the
	// next track.
	private prepareTechnoLoop(
		ctx: VoiceContext,
		voices: VoiceSet,
		out: Tone.Gain,
		verb: Tone.Gain,
		first: Composition,
	): PreparedGenre {
		let piece = first;
		let slice = 0;
		let cycleStartTime = 0;
		let currentSpb = 60 / piece.tempo;
		ctx.spb = currentSpb;
		const loop = new Tone.Loop((time) => {
			if (slice === 0) {
				cycleStartTime = time;
			}
			if (slice < piece.beats) {
				const sliceEvents = piece.events.filter(
					(event) => event.time >= slice && event.time < slice + 1,
				);
				dispatchEvents(voices, sliceEvents, cycleStartTime, currentSpb);
			}
			slice += 1;
			if (slice >= piece.beats + TECHNO_GAP_BEATS) {
				piece = compositionForGenre("techno");
				currentSpb = 60 / piece.tempo;
				ctx.spb = currentSpb;
				Tone.getTransport().bpm.value = piece.tempo;
				slice = 0;
			}
		}, SLICE_INTERVAL);
		return {
			tempo: first.tempo,
			dispose: () => {
				loop.dispose();
				voices.dispose();
				out.dispose();
				verb.dispose();
			},
			loop,
			out,
			verb,
			voices,
		};
	}

	// The endless-sonatina counter: every installed piece and every wrap
	// composes the next seed synchronously, so scheduling never awaits.
	private nextSonatina(): Composition {
		const piece = composeSonatina(this.sonatinaSeed);
		this.sonatinaSeed += 1;
		return piece;
	}

	private installPrepared(prepared: PreparedGenre): void {
		const transport = Tone.getTransport();
		// A racing start may have installed first; clear it so only the
		// latest install survives. Switch/stop paths already detached, so
		// this is usually a no-op.
		this.stopLoopScheduling();
		this.disposeCurrentVoices();
		this.live = {
			out: prepared.out,
			verb: prepared.verb,
			voices: prepared.voices,
		};
		this.loop = prepared.loop;
		this.installedTempo = prepared.tempo;
		transport.bpm.value = prepared.tempo;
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
		this.live?.voices.dispose();
		this.live?.out.dispose();
		this.live?.verb.dispose();
		this.live = null;
	}

	private retireCurrentVoices(): void {
		const live = this.live;
		this.live = null;
		if (live === null) {
			return;
		}
		live.out.gain.rampTo(0, SWITCH_FADE_SECONDS);
		live.verb.gain.rampTo(0, SWITCH_FADE_SECONDS);
		const timeout = setTimeout(() => {
			live.voices.dispose();
			live.out.dispose();
			live.verb.dispose();
			this.retired = this.retired.filter(
				(entry) => entry.voices !== live.voices,
			);
		}, RETIRED_TAIL_MS);
		this.retired.push({
			out: live.out,
			timeout,
			verb: live.verb,
			voices: live.voices,
		});
	}

	private flushRetired(): void {
		for (const entry of this.retired) {
			clearTimeout(entry.timeout);
			entry.voices.dispose();
			entry.out.dispose();
			entry.verb.dispose();
		}
		this.retired = [];
	}
}

export function volumeToDb(value: number): number {
	const clamped = clampVolume(value);
	return clamped <= 0 ? -Infinity : Tone.gainToDb(clamped / 100);
}

function clampVolume(value: number): number {
	return Math.min(100, Math.max(0, value));
}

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
