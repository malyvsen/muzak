import * as Tone from "tone";
import { HIGH_BAND, LOW_BAND } from "./ambient/theory";
import type { MusicEvent, Voice } from "./compositions";

// Per-generation routing: builders write dry to `out` and wet to `verb`,
// so switching generations can fade the old buses without touching shared
// `master` / `reverb`.
export interface VoiceContext {
	out: Tone.Gain;
	spb: number;
	verb: Tone.Gain;
}

export interface VoiceSet {
	dispose(): void;
	trigger(event: MusicEvent, time: number): void;
}

type ToneEvent = Extract<MusicEvent, { kind: "tone" }>;

interface Triggerable {
	triggerAttackRelease(
		note: string,
		duration: number,
		time: number,
		velocity: number,
	): void;
}

export function buildPiano(ctx: VoiceContext, piano: Tone.Sampler): VoiceSet {
	const disposeTrim = attachPianoTrim(piano, ctx, 0);
	const bassMono = monoVoice("bass");
	return {
		dispose: () => {
			disposeTrim();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			if (event.voice === "bass") {
				bassMono(time, () => triggerTone(piano, ctx, event, time));
				return;
			}
			triggerTone(piano, ctx, event, time);
		},
	};
}

export function buildSonatina(
	ctx: VoiceContext,
	samplers: { piano: Tone.Sampler; violin: Tone.Sampler },
): VoiceSet {
	const { piano, violin } = samplers;
	const disposeTrim = attachPianoTrim(piano, ctx, -2);
	const disposeViolin = connectSampler(violin, ctx, { verb: true });
	const bassMono = monoVoice("bass");
	return {
		dispose: () => {
			disposeTrim();
			disposeViolin();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			if (event.voice === "bass") {
				bassMono(time, () => triggerTone(piano, ctx, event, time));
				return;
			}
			triggerTone(violin, ctx, event, time);
		},
	};
}

export function buildJazz(
	ctx: VoiceContext,
	samplers: { bass: Tone.Sampler; piano: Tone.Sampler; trumpet: Tone.Sampler },
): VoiceSet {
	const { bass, piano, trumpet } = samplers;
	const disposeTrim = attachPianoTrim(piano, ctx, -2);
	const disposeBass = connectSampler(bass, ctx, { verb: false });
	const disposeTrumpet = connectSampler(trumpet, ctx, { verb: true });
	// Quiet swing kit under the sampled voices: ride on hat, snare comp on
	// clap, feathered kick on kick. Per-kind mono guards keep simultaneous
	// drum kinds from tripping start-time asserts.
	const groove = createGroove(ctx, {
		clap: -18,
		hat: -20,
		kick: -16,
	});
	const bassMono = monoVoice("bass");
	const trumpetMono = monoVoice("trumpet");
	return {
		dispose: () => {
			disposeTrim();
			disposeBass();
			disposeTrumpet();
			groove.dispose();
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				if (event.voice === "bass") {
					bassMono(time, () => triggerTone(bass, ctx, event, time));
					return;
				}
				if (event.voice === "trumpet") {
					trumpetMono(time, () => triggerTone(trumpet, ctx, event, time));
					return;
				}
				triggerTone(piano, ctx, event, time);
				return;
			}
			groove.trigger(event, time);
		},
	};
}

export function buildPop(
	ctx: VoiceContext,
	samplers: {
		cello: Tone.Sampler;
		piano: Tone.Sampler;
		trumpet: Tone.Sampler;
		violin: Tone.Sampler;
	},
): VoiceSet {
	const { cello, piano, trumpet, violin } = samplers;
	const disposeTrim = attachPianoTrim(piano, ctx, -3);
	const disposeCello = connectSampler(cello, ctx, { verb: false });
	const disposeViolin = connectSampler(violin, ctx, { verb: true });
	const disposeTrumpet = connectSampler(trumpet, ctx, { verb: true });
	// Soft electronic groove under the classical voices, quieter than techno.
	const groove = createGroove(ctx, {
		clap: -15,
		hat: -19,
		kick: -10,
	});
	const bassMono = monoVoice("bass");
	const trumpetMono = monoVoice("trumpet");
	return {
		dispose: () => {
			disposeTrim();
			disposeCello();
			disposeViolin();
			disposeTrumpet();
			groove.dispose();
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				if (event.voice === "bass") {
					bassMono(time, () => triggerTone(cello, ctx, event, time));
					return;
				}
				if (event.voice === "pad") {
					triggerTone(piano, ctx, event, time);
					return;
				}
				if (event.voice === "trumpet") {
					trumpetMono(time, () => triggerTone(trumpet, ctx, event, time));
					return;
				}
				triggerTone(violin, ctx, event, time);
				return;
			}
			groove.trigger(event, time);
		},
	};
}

export function buildAmbient(
	ctx: VoiceContext,
	samplers: {
		cello: Tone.Sampler;
		piano: Tone.Sampler;
		violin: Tone.Sampler;
	},
): VoiceSet {
	const { cello, piano, violin } = samplers;
	const disposeTrim = attachPianoTrim(piano, ctx, 0);
	const disposeCello = connectSampler(cello, ctx, { verb: true });
	const disposeViolin = connectSampler(violin, ctx, { verb: true });
	// The sine wash survives for mid-register pads. Pizz bass and trumpet
	// stay out of the bank: they fight the sustained sparse style the
	// composer writes for.
	const wash = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 1.5, decay: 1.5, sustain: 0.8, release: 4 },
		oscillator: { type: "sine" },
		volume: -9,
	});
	connectBoth(wash, ctx);
	return {
		dispose: () => {
			disposeTrim();
			disposeCello();
			disposeViolin();
			wash.dispose();
		},
		trigger: (event, time) => {
			if (event.kind !== "tone") {
				return;
			}
			// Register bands match the composer's (see ambient/theory):
			// low pads to cello, high pads to violin, mid pads to the wash;
			// lead droplets to piano. Out-of-band pads fall through to the
			// wash, which renders any MIDI safely.
			if (event.voice === "lead") {
				triggerTone(piano, ctx, event, time);
				return;
			}
			if (event.midi <= LOW_BAND.high) {
				triggerTone(cello, ctx, event, time);
			} else if (event.midi >= HIGH_BAND.low) {
				triggerTone(violin, ctx, event, time);
			} else {
				triggerTone(wash, ctx, event, time);
			}
		},
	};
}

export function buildTechno(
	ctx: VoiceContext,
	samplers: {
		bass: Tone.Sampler;
		cello: Tone.Sampler;
		piano: Tone.Sampler;
		trumpet: Tone.Sampler;
		violin: Tone.Sampler;
	},
): VoiceSet {
	const bass = new Tone.MonoSynth({
		envelope: { attack: 0.005, decay: 0.15, sustain: 0.4, release: 0.2 },
		filter: { Q: 4, rolloff: -24, type: "lowpass" },
		filterEnvelope: { attack: 0.005, decay: 0.1, sustain: 0.3, release: 0.2 },
		oscillator: { type: "sawtooth" },
		volume: -10,
	});
	// Stabs are three-note chords sharing one time; a monophonic Synth would
	// throw its strictly-greater start-time assert on the second note.
	const stab = new Tone.PolySynth(Tone.Synth, {
		envelope: { attack: 0.005, decay: 0.12, sustain: 0, release: 0.1 },
		oscillator: { type: "square" },
		volume: -12,
	});
	const groove = createGroove(ctx, {
		clap: -13,
		hat: -16,
		kick: -6,
	});
	bass.connect(ctx.out);
	connectBoth(stab, ctx);
	// One long-lived generation serves every palette: per-piece choice is
	// event sparsity, so all five colours stay connected and silent when
	// the piece emits no events for them. Pad carries sampled bass to avoid
	// colliding with synth bass on "bass".
	const samplerByVoice: Partial<Record<Voice, Tone.Sampler>> = {
		cello: samplers.cello,
		pad: samplers.bass,
		piano: samplers.piano,
		trumpet: samplers.trumpet,
		violin: samplers.violin,
	};
	const disposers = [
		attachPianoTrim(samplers.piano, ctx, -5),
		connectSampler(samplers.bass, ctx, { verb: false }),
		connectSampler(samplers.cello, ctx, { verb: false }),
		connectSampler(samplers.violin, ctx, { verb: true }),
		connectSampler(samplers.trumpet, ctx, { verb: true }),
	];
	const bassMono = monoVoice("bass");
	return {
		dispose: () => {
			bass.dispose();
			stab.dispose();
			groove.dispose();
			for (const dispose of disposers) {
				dispose();
			}
		},
		trigger: (event, time) => {
			if (event.kind === "tone") {
				if (event.voice === "bass") {
					bassMono(time, () => triggerTone(bass, ctx, event, time));
					return;
				}
				if (event.voice === "lead") {
					triggerTone(stab, ctx, event, time);
					return;
				}
				const sampler = samplerByVoice[event.voice];
				if (sampler !== undefined) {
					triggerTone(sampler, ctx, event, time);
				}
				return;
			}
			groove.trigger(event, time);
		},
	};
}

function triggerTone(
	source: Triggerable,
	ctx: VoiceContext,
	event: ToneEvent,
	time: number,
): void {
	source.triggerAttackRelease(
		Tone.Frequency(event.midi, "midi").toNote(),
		event.duration * ctx.spb,
		time,
		event.velocity,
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

// Shared samplers stay owned by the cache: connect here, disconnect on
// dispose. `verb: true` routes to both buses, otherwise dry only.
function connectSampler(
	sampler: Tone.Sampler,
	ctx: VoiceContext,
	opts: { verb: boolean },
): () => void {
	sampler.connect(ctx.out);
	if (opts.verb) {
		sampler.connect(ctx.verb);
	}
	return () => {
		sampler.disconnect(ctx.out);
		if (opts.verb) {
			sampler.disconnect(ctx.verb);
		}
	};
}

// Owned synths fan to both buses; shared samplers use connectSampler
// above so dispose disconnects instead of disposing the cache's node.
function connectBoth(
	node: { connect(destination: Tone.Gain): void },
	ctx: VoiceContext,
): void {
	node.connect(ctx.out);
	node.connect(ctx.verb);
}

// Per-generation trim keeps the shared piano's connections isolated:
// disposing one generation disconnects only its own trim. A negative level
// tucks comp under the lead.
function attachPianoTrim(
	piano: Tone.Sampler,
	ctx: VoiceContext,
	db: number,
): () => void {
	const trim = new Tone.Gain(Tone.dbToGain(db));
	piano.connect(trim);
	connectBoth(trim, ctx);
	return () => {
		piano.disconnect(trim);
		trim.dispose();
	};
}

function createGroove(
	ctx: VoiceContext,
	volumes: { clap: number; hat: number; kick: number },
): VoiceSet {
	const kick = new Tone.MembraneSynth({
		envelope: { attack: 0.001, decay: 0.3, sustain: 0.1, release: 0.4 },
		octaves: 6,
		pitchDecay: 0.02,
		volume: volumes.kick,
	});
	const hat = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.03, sustain: 0 },
		noise: { type: "white" },
		volume: volumes.hat,
	});
	const clap = new Tone.NoiseSynth({
		envelope: { attack: 0.001, decay: 0.15, sustain: 0 },
		noise: { type: "white" },
		volume: volumes.clap,
	});
	const clapFilter = new Tone.Filter(1800, "bandpass");
	kick.connect(ctx.out);
	hat.connect(ctx.out);
	clap.connect(clapFilter);
	clapFilter.connect(ctx.out);
	clapFilter.connect(ctx.verb);
	const kickMono = monoVoice("kick");
	const hatMono = monoVoice("hat");
	const clapMono = monoVoice("clap");
	return {
		dispose: () => {
			kick.dispose();
			hat.dispose();
			clap.dispose();
			clapFilter.dispose();
		},
		trigger: (event, time) => {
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
			if (event.kind === "clap") {
				clapMono(time, () =>
					clap.triggerAttackRelease("16n", time, event.velocity),
				);
				return;
			}
		},
	};
}
