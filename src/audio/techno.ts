import type { Composition, MusicEvent } from "./compositions";
import type { SampleInstrument } from "./samples";

// Setup → core loop → arrangement → humanization, modelled on a producer
// arc: pick tempo/root/palette, write an idiomatic groove, arrange it into
// sections so duration falls out, then humanize velocities and fills.
export type TechnoRandom = () => number;

export interface TechnoPalette {
	colour: SampleInstrument | null;
	stab: boolean;
}

export interface TechnoPiece extends Composition {
	bpm: number;
	palette: TechnoPalette;
	root: number;
	// tempo mirrors bpm so the piece satisfies Composition once wired into
	// compositionForGenre; the engine retunes the transport from it.
}

export function composeTechno(random: TechnoRandom = Math.random): TechnoPiece {
	const bpm = rollBpm(random);
	const root = rollRoot(random);
	const palette = rollPalette(random);
	const sections = rollSections(random);
	const events = arrangeSections(sections, root, palette, random);
	const humanized = humanize(events, random);
	const beats = totalBeats(sections);
	return { beats, bpm, events: humanized, palette, root, tempo: bpm };
}

// Deterministic RNG for tests; runtime passes Math.random.
export function createSeededRandom(seed: number): TechnoRandom {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

const TECHNO_BPM_MIN = 124;
const TECHNO_BPM_MAX = 136;
const TECHNO_BPM_FOCUS_LOW = 128;
const TECHNO_BPM_FOCUS_HIGH = 132;

// Low E/F/G territory an octave up for audibility: E2/F2/G2 sits in the
// bass sampler range so a sampled-bass colour can double the same root.
const TECHNO_ROOTS = [40, 41, 43] as const;

const COLOUR_CHOICES: readonly SampleInstrument[] = [
	"piano",
	"cello",
	"violin",
	"trumpet",
	"bass",
] as const;

type SectionName =
	| "intro"
	| "grooveA"
	| "grooveB"
	| "breakdown"
	| "peak"
	| "outro";

interface Section {
	bars: number;
	name: SectionName;
}

function rollBpm(random: TechnoRandom): number {
	if (random() < 0.7) {
		return (
			TECHNO_BPM_FOCUS_LOW +
			Math.floor(random() * (TECHNO_BPM_FOCUS_HIGH - TECHNO_BPM_FOCUS_LOW + 1))
		);
	}
	return (
		TECHNO_BPM_MIN +
		Math.floor(random() * (TECHNO_BPM_MAX - TECHNO_BPM_MIN + 1))
	);
}

function rollRoot(random: TechnoRandom): number {
	const pick = TECHNO_ROOTS[Math.floor(random() * TECHNO_ROOTS.length)];
	if (pick === undefined) {
		throw new Error("Empty techno root table");
	}
	return pick;
}

function rollPalette(random: TechnoRandom): TechnoPalette {
	const stab = random() < 0.8;
	if (random() < 0.7) {
		return { colour: null, stab };
	}
	const colour =
		COLOUR_CHOICES[Math.floor(random() * COLOUR_CHOICES.length)] ?? null;
	return { colour, stab };
}

function rollBars(random: TechnoRandom, small: number, large: number): number {
	return random() < 0.5 ? small : large;
}

function rollSections(random: TechnoRandom): Section[] {
	const sections: Section[] = [
		{ bars: rollBars(random, 4, 8), name: "intro" },
		{ bars: rollBars(random, 8, 16), name: "grooveA" },
	];
	if (random() < 0.5) {
		sections.push({ bars: 8, name: "grooveB" });
	}
	sections.push(
		{ bars: rollBars(random, 4, 8), name: "breakdown" },
		{ bars: rollBars(random, 8, 16), name: "peak" },
		{ bars: rollBars(random, 4, 8), name: "outro" },
	);
	return sections;
}

function totalBeats(sections: readonly Section[]): number {
	return sections.reduce((sum, section) => sum + section.bars * 4, 0);
}

function arrangeSections(
	sections: readonly Section[],
	root: number,
	palette: TechnoPalette,
	random: TechnoRandom,
): MusicEvent[] {
	const events: MusicEvent[] = [];
	let barCursor = 0;
	for (const section of sections) {
		for (let bar = 0; bar < section.bars; bar += 1) {
			const barTime = (barCursor + bar) * 4;
			const isLastBar = bar === section.bars - 1;
			writeBar(
				section.name,
				bar,
				barTime,
				isLastBar,
				root,
				palette,
				events,
				random,
			);
		}
		barCursor += section.bars;
	}
	return events;
}

function writeBar(
	section: SectionName,
	barInSection: number,
	barTime: number,
	isLastBar: boolean,
	root: number,
	palette: TechnoPalette,
	events: MusicEvent[],
	random: TechnoRandom,
): void {
	switch (section) {
		case "intro":
			writeIntroBar(barInSection, barTime, events);
			break;
		case "grooveA":
			writeGrooveBar(barTime, barInSection, root, palette, "A", events);
			if (isLastBar && random() < 0.5) {
				writeHatFill(barTime, events);
			}
			break;
		case "grooveB":
			writeGrooveBar(barTime, barInSection, root, palette, "B", events);
			if (isLastBar && random() < 0.5) {
				writeHatFill(barTime, events);
			}
			break;
		case "breakdown":
			writeBreakdownBar(barTime, barInSection, root, palette, events);
			break;
		case "peak":
			writeGrooveBar(barTime, barInSection, root, palette, "A", events, true);
			if (isLastBar) {
				writeHatFill(barTime, events);
			}
			break;
		case "outro":
			writeOutroBar(barTime, barInSection, root, events);
			break;
	}
}

// Intro builds drums only: kick throughout, hats from halfway, clap last bar.
function writeIntroBar(
	barInSection: number,
	barTime: number,
	events: MusicEvent[],
): void {
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({
			kind: "kick",
			time: barTime + beat,
			velocity: beat % 4 === 0 ? 1 : 0.9,
		});
	}
	if (barInSection >= 2) {
		for (let beat = 0; beat < 4; beat += 1) {
			events.push({
				kind: "hat",
				time: barTime + beat + 0.5,
				velocity: beat % 2 === 1 ? 0.75 : 0.6,
			});
		}
	}
	if (barInSection >= 3) {
		for (const offset of [1, 3]) {
			events.push({ kind: "clap", time: barTime + offset, velocity: 0.8 });
		}
	}
}

function writeGrooveBar(
	barTime: number,
	barInSection: number,
	root: number,
	palette: TechnoPalette,
	variant: "A" | "B",
	events: MusicEvent[],
	denseStab = false,
): void {
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({
			kind: "kick",
			time: barTime + beat,
			velocity: beat % 4 === 0 ? 1 : 0.9,
		});
	}
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({
			kind: "hat",
			time: barTime + beat + 0.5,
			velocity: beat % 2 === 1 ? 0.75 : 0.6,
		});
	}
	for (const offset of [1, 3]) {
		events.push({ kind: "clap", time: barTime + offset, velocity: 0.8 });
	}
	writeBassBar(barTime, root, variant, events);
	if (palette.stab && (denseStab || barInSection % 2 === 0)) {
		writeStab(barTime + 1.5, root, events);
	}
	if (palette.colour !== null && barInSection % 2 === 1) {
		writeColour(barTime + 3.5, root, palette.colour, events);
	}
}

// Breakdown drops drums to expose harmony: bass plus stabs/colour.
function writeBreakdownBar(
	barTime: number,
	barInSection: number,
	root: number,
	palette: TechnoPalette,
	events: MusicEvent[],
): void {
	writeBassBar(barTime, root, "A", events);
	if (palette.stab) {
		writeStab(barTime + 1.5, root, events);
	}
	if (palette.colour !== null) {
		writeColour(barTime + 3.5, root, palette.colour, events);
	} else if (!palette.stab && barInSection === 0) {
		// Minimal electronic-only palette without stabs still exposes the bass.
	}
}

// Stripped outro: kick plus bass, last bar kick only for a clean tail.
function writeOutroBar(
	barTime: number,
	barInSection: number,
	root: number,
	events: MusicEvent[],
): void {
	void barInSection;
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({
			kind: "kick",
			time: barTime + beat,
			velocity: beat % 4 === 0 ? 1 : 0.9,
		});
	}
	writeBassBar(barTime, root, "A", events);
}

function writeBassBar(
	barTime: number,
	root: number,
	variant: "A" | "B",
	events: MusicEvent[],
): void {
	for (let step = 0; step < 16; step += 1) {
		let offset = 0;
		if (step % 8 === 7) {
			offset = 12;
		} else if (variant === "B" && (step === 6 || step === 14)) {
			offset = 7;
		}
		events.push({
			duration: 0.22,
			kind: "tone",
			midi: root + offset,
			time: barTime + step * 0.25,
			velocity: step % 4 === 0 ? 0.7 : 0.45,
			voice: "bass",
		});
	}
}

// Sparse minor stabs on lead, never on bass so mono asserts never fire.
function writeStab(at: number, root: number, events: MusicEvent[]): void {
	const chord = [root + 24, root + 27, root + 31];
	for (const midi of chord) {
		events.push({
			duration: 0.18,
			kind: "tone",
			midi,
			time: at,
			velocity: 0.5,
			voice: "lead",
		});
	}
}

// One sampled colour at most; voice identifies the sampler so the superset
// graph can stay connected and the piece selects via event sparsity. Pad
// carries sampled bass to avoid colliding with synth bass on "bass".
function writeColour(
	at: number,
	root: number,
	colour: SampleInstrument,
	events: MusicEvent[],
): void {
	switch (colour) {
		case "piano": {
			const chord = [root + 27, root + 31, root + 34];
			for (const midi of chord) {
				events.push({
					duration: 0.5,
					kind: "tone",
					midi,
					time: at,
					velocity: 0.5,
					voice: "piano",
				});
			}
			break;
		}
		case "cello":
			events.push({
				duration: 3,
				kind: "tone",
				midi: root + 12,
				time: at - 1.5,
				velocity: 0.5,
				voice: "cello",
			});
			break;
		case "violin":
			events.push({
				duration: 3,
				kind: "tone",
				midi: root + 36,
				time: at - 1.5,
				velocity: 0.45,
				voice: "violin",
			});
			break;
		case "trumpet":
			events.push({
				duration: 0.5,
				kind: "tone",
				midi: root + 36,
				time: at,
				velocity: 0.55,
				voice: "trumpet",
			});
			break;
		case "bass":
			events.push({
				duration: 3,
				kind: "tone",
				midi: root,
				time: at - 1.5,
				velocity: 0.5,
				voice: "pad",
			});
			break;
	}
}

// 16th hat roll in the fill bar; times avoid existing off-beat hats so the
// hat voice stays strictly increasing.
function writeHatFill(barTime: number, events: MusicEvent[]): void {
	for (const offset of [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]) {
		events.push({
			kind: "hat",
			time: barTime + offset,
			velocity: 0.65,
		});
	}
}

function humanize(
	events: readonly MusicEvent[],
	random: TechnoRandom,
): MusicEvent[] {
	return events.map((event) => {
		const jitter = 0.9 + random() * 0.2;
		const velocity = Math.min(1, Math.max(0.01, event.velocity * jitter));
		return { ...event, velocity };
	});
}
