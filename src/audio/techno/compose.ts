import type { Composition, MusicEvent } from "../compositions";
import { createRandomSource, type RandomSource, randomSeed } from "../rng";
import {
	buildSections,
	pickPalette,
	pickRoot,
	pickTempo,
	TECHNO_TAIL_BEATS,
	type TechnoPalette,
	type TechnoSection,
	type TechnoSectionName,
} from "./theory";

// Setup → core loop → arrangement → humanization, modelled on a producer
// arc: pick tempo/root/palette, write an idiomatic groove, arrange it into
// sections so duration falls out, then humanize velocities and fills.
export interface TechnoPiece extends Composition {
	palette: TechnoPalette;
	root: number;
}

export function composeTechno(seed: number = randomSeed()): TechnoPiece {
	const random = createRandomSource(seed);
	const tempo = pickTempo(random);
	const root = pickRoot(random);
	const palette = pickPalette(random);
	const sections = buildSections(random);
	const events = arrangeSections(sections, root, palette, random);
	const beats =
		sections.reduce((sum, section) => sum + section.bars * 4, 0) +
		TECHNO_TAIL_BEATS;
	return { beats, events: humanize(events, random), palette, root, tempo };
}

function arrangeSections(
	sections: readonly TechnoSection[],
	root: number,
	palette: TechnoPalette,
	random: RandomSource,
): MusicEvent[] {
	const events: MusicEvent[] = [];
	let barCursor = 0;
	for (const section of sections) {
		for (let bar = 0; bar < section.bars; bar += 1) {
			const barTime = (barCursor + bar) * 4;
			writeBar(
				section.name,
				bar,
				barTime,
				bar === section.bars - 1,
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
	section: TechnoSectionName,
	barInSection: number,
	barTime: number,
	isLastBar: boolean,
	root: number,
	palette: TechnoPalette,
	events: MusicEvent[],
	random: RandomSource,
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
			writeBreakdownBar(barTime, root, palette, events);
			break;
		case "peak":
			writeGrooveBar(barTime, barInSection, root, palette, "A", events, true);
			if (isLastBar) {
				writeHatFill(barTime, events);
			}
			break;
		case "outro":
			writeOutroBar(barTime, root, events);
			break;
	}
}

// Intro builds drums only: kick throughout, hats from halfway, clap last bar.
function writeIntroBar(
	barInSection: number,
	barTime: number,
	events: MusicEvent[],
): void {
	writeKicks(barTime, events);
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
	writeKicks(barTime, events);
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
	}
}

// Stripped outro: kick plus bass for a clean tail.
function writeOutroBar(
	barTime: number,
	root: number,
	events: MusicEvent[],
): void {
	writeKicks(barTime, events);
	writeBassBar(barTime, root, "A", events);
}

function writeKicks(barTime: number, events: MusicEvent[]): void {
	for (let beat = 0; beat < 4; beat += 1) {
		events.push({
			kind: "kick",
			time: barTime + beat,
			velocity: beat === 0 ? 1 : 0.9,
		});
	}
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

// One sampled colour at most: the superset graph stays connected and the
// piece selects via event sparsity. Pad carries sampled bass to avoid
// colliding with synth bass on "bass".
function writeColour(
	at: number,
	root: number,
	colour: NonNullable<TechnoPalette["colour"]>,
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

// 16th hat roll in the fill bar; times avoid off-beat hats so the hat voice
// stays strictly increasing.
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
	random: RandomSource,
): MusicEvent[] {
	return events.map((event) => {
		const jitter = 0.9 + random() * 0.2;
		const velocity = Math.min(1, Math.max(0.01, event.velocity * jitter));
		return { ...event, velocity };
	});
}
