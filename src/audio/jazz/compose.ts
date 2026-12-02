import type { Composition, MusicEvent } from "../compositions";
import {
	buildForm,
	type ChordSymbol,
	chordToneSemitones,
	pickTempo,
	pickTonic,
} from "./harmony";
import { swingTime } from "./rhythm";
import { intBetween, pickFrom, type Random } from "./rng";

export function composeJazz(random?: Random): Composition {
	const rng = random ?? Math.random;
	const tempo = pickTempo(rng);
	const tonic = pickTonic(rng);
	const form = buildForm(rng, tonic);
	const introBars = rng() < 0.5 ? 0 : 4;
	const soloChoruses = rng() < 0.5 ? 1 : 2;
	const chorusCount = 2 + soloChoruses;
	const introChords = buildIntro(tonic);
	const endingChords = buildEnding(tonic, form.bars[0]);
	const allBars: ChordSymbol[] = [
		...introChords.slice(0, introBars),
		...repeatBars(form.bars, chorusCount),
		...endingChords,
	];
	const beats = allBars.length * 4;
	const bassRoots = planBassRoots(rng, allBars);
	const events: MusicEvent[] = [];
	writeBass(rng, events, allBars, bassRoots);
	writeComp(rng, events, allBars, 66);
	writeTrumpet(rng, events, allBars, introBars, form.bars.length, chorusCount);
	writeDrums(rng, events, allBars, form.bars.length);
	writeFinalHit(events, allBars, tonic, form.bars[0]);
	return { beats, events, tempo };
}

function repeatBars(bars: ChordSymbol[], times: number): ChordSymbol[] {
	const out: ChordSymbol[] = [];
	for (let i = 0; i < times; i += 1) {
		out.push(...bars);
	}
	return out;
}

function buildIntro(tonic: number): ChordSymbol[] {
	return [
		{ quality: "maj7", root: tonic },
		{ quality: "min7", root: (tonic + 9) % 12 },
		{ quality: "min7", root: (tonic + 2) % 12 },
		{ quality: "dom7", root: (tonic + 7) % 12 },
	];
}

function buildEnding(
	tonic: number,
	one: ChordSymbol | undefined,
): ChordSymbol[] {
	const tonicChord: ChordSymbol =
		one === undefined ? { quality: "maj7", root: tonic } : { ...one };
	return [{ quality: "dom7", root: (tonic + 7) % 12 }, tonicChord];
}

function nearestMidiWithPc(
	pitchClass: number,
	near: number,
	low: number,
	high: number,
): number {
	let best = low + ((((pitchClass - low) % 12) + 12) % 12);
	let bestDistance = Math.abs(best - near);
	for (let midi = best + 12; midi <= high; midi += 12) {
		const distance = Math.abs(midi - near);
		if (distance < bestDistance) {
			best = midi;
			bestDistance = distance;
		}
	}
	for (let midi = best - 12; midi >= low; midi -= 12) {
		const distance = Math.abs(midi - near);
		if (distance < bestDistance) {
			best = midi;
			bestDistance = distance;
		}
	}
	return best;
}

function planBassRoots(rng: Random, bars: ChordSymbol[]): number[] {
	const roots: number[] = [];
	let near = 36;
	for (const bar of bars) {
		const root = nearestMidiWithPc(bar.root, near, 32, 40);
		roots.push(root);
		near = root + (rng() < 0.5 ? 0 : 1);
	}
	return roots;
}

function writeBass(
	rng: Random,
	events: MusicEvent[],
	bars: ChordSymbol[],
	roots: number[],
): void {
	const lastBar = bars.length - 1;
	for (let bar = 0; bar < bars.length; bar += 1) {
		if (bar === lastBar) {
			continue;
		}
		const chord = bars[bar];
		const root = roots[bar];
		const nextRoot = roots[Math.min(bar + 1, lastBar)];
		if (chord === undefined || root === undefined || nextRoot === undefined) {
			throw new Error(`Missing bass bar ${bar}`);
		}
		const thirdInterval = chord.quality === "min7" ? 3 : 4;
		const fifth = clampMidi(root + 7, 29, 48);
		const third = clampMidi(root + thirdInterval, 29, 48);
		const beatThree = rng() < 0.5 ? third : fifth;
		const second =
			beatThree > root
				? clampMidi(root + intBetween(rng, 1, 2), 29, 48)
				: clampMidi(root - intBetween(rng, 1, 2), 29, 48);
		const approaches = [nextRoot + 1, nextRoot - 1, nextRoot + 2, nextRoot - 2];
		const viable = approaches.filter((midi) => midi >= 29 && midi <= 48);
		const approach =
			viable.length === 0 ? nextRoot : pickFrom(rng, viable as number[]);
		const times = [bar * 4, bar * 4 + 1, bar * 4 + 2, bar * 4 + 3];
		const midis = [root, second, beatThree, approach];
		for (let q = 0; q < 4; q += 1) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: midis[q] as number,
				time: times[q] as number,
				velocity: q === 0 ? 0.62 : 0.58,
				voice: "bass",
			});
		}
	}
}

function writeComp(
	rng: Random,
	events: MusicEvent[],
	bars: ChordSymbol[],
	anchor: number,
): number {
	const lastBar = bars.length - 1;
	let center = anchor;
	for (let bar = 0; bar < bars.length; bar += 1) {
		if (bar === lastBar) {
			continue;
		}
		const chord = bars[bar];
		if (chord === undefined) {
			throw new Error(`Missing comp bar ${bar}`);
		}
		const roll = rng();
		let offsets: number[];
		if (roll < 0.2) {
			continue;
		} else if (roll < 0.45) {
			offsets = [pickFrom(rng, [0, 1, 2])];
		} else {
			offsets = pickFrom(rng, [
				[0, 1.5],
				[0, 2.5],
				[1, 2.5],
				[0.5, 2],
			] as number[][]);
		}
		for (const offset of offsets) {
			const voicing = buildVoicing(rng, chord, center);
			center = average(voicing);
			const time = swingTime(bar * 4 + (offset as number));
			for (const midi of voicing) {
				events.push({
					duration: 0.7,
					kind: "tone",
					midi,
					time,
					velocity: 0.5,
					voice: "lead",
				});
			}
		}
	}
	return center;
}

function buildVoicing(
	rng: Random,
	chord: ChordSymbol,
	center: number,
): number[] {
	const thirdInterval = chord.quality === "min7" ? 3 : 4;
	const seventhInterval = chord.quality === "maj7" ? 11 : 10;
	const thirdPc = (chord.root + thirdInterval) % 12;
	const seventhPc = (chord.root + seventhInterval) % 12;
	const third = nearestMidiWithPc(thirdPc, center, 60, 72);
	const seventh = nearestMidiWithPc(seventhPc, center, 60, 72);
	const countRoll = rng();
	const extraChoices: number[] = [];
	if (countRoll < 0.15) {
		return uniqueSorted([third, seventh]);
	}
	const fifthPc = (chord.root + 7) % 12;
	const ninthPc = (chord.root + 2) % 12;
	if (rng() < 0.5) {
		extraChoices.push(nearestMidiWithPc(ninthPc, center, 60, 72));
	} else {
		extraChoices.push(nearestMidiWithPc(fifthPc, center, 60, 72));
	}
	if (countRoll > 0.85) {
		extraChoices.push(nearestMidiWithPc(chord.root, center, 60, 72));
	}
	return uniqueSorted([third, seventh, ...extraChoices]);
}

function writeTrumpet(
	rng: Random,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	introBars: number,
	formLength: number,
	chorusCount: number,
): void {
	for (let chorus = 0; chorus < chorusCount; chorus += 1) {
		const chorusStartBar = introBars + chorus * formLength;
		const isSolo = chorus > 0 && chorus < chorusCount - 1;
		const isFinalSolo = isSolo && chorus === chorusCount - 2;
		if (!isSolo) {
			writeHeadChorus(rng, events, allBars, chorusStartBar, formLength);
		} else {
			writeSoloChorus(
				rng,
				events,
				allBars,
				chorusStartBar,
				formLength,
				isFinalSolo,
			);
		}
	}
}

function writeHeadChorus(
	rng: Random,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
): void {
	const rhythmShapes: number[][] = [
		[0, 0.5, 1, 2, 3],
		[0, 1, 1.5, 2.5, 3],
		[0.5, 1, 2, 2.5, 3.5],
	];
	let shape = pickFrom(rng, rhythmShapes);
	for (let group = 0; group < formLength; group += 2) {
		if (group > 0 && rng() < 0.4) {
			shape = pickFrom(rng, rhythmShapes);
		}
		for (const offset of shape) {
			const beat = (chorusStartBar + group) * 4 + offset;
			const barIndex = Math.floor(beat / 4);
			const chord = allBars[barIndex];
			if (chord === undefined) {
				continue;
			}
			const midi = pickChordTone(rng, chord, 72, 69, 84);
			events.push({
				duration: offset % 1 === 0 ? 0.9 : 0.45,
				kind: "tone",
				midi,
				time: swingTime(beat),
				velocity: 0.58,
				voice: "trumpet",
			});
		}
	}
}

function writeSoloChorus(
	rng: Random,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
	climax: boolean,
): void {
	const center = climax ? 79 : 74;
	let bar = 0;
	while (bar < formLength) {
		const phraseLen = Math.min(formLength - bar, intBetween(rng, 2, 4));
		let beat = (chorusStartBar + bar) * 4;
		const phraseEnd = beat + phraseLen * 4;
		while (beat < phraseEnd - 0.25) {
			if (rng() < (climax ? 0.08 : 0.16)) {
				beat += 0.5;
				continue;
			}
			const barIndex = Math.floor(beat / 4);
			const chord = allBars[barIndex];
			if (chord === undefined) {
				break;
			}
			const midi = pickSoloNote(rng, chord, center);
			const held = rng() < 0.1;
			const step = rng() < 0.7 ? 0.5 : 1;
			events.push({
				duration: held ? 1.8 : step === 1 ? 0.9 : 0.45,
				kind: "tone",
				midi,
				time: swingTime(beat),
				velocity: climax ? 0.62 : 0.56,
				voice: "trumpet",
			});
			beat += held ? 1 : step;
		}
		bar += phraseLen + 1;
	}
}

function pickChordTone(
	rng: Random,
	chord: ChordSymbol,
	center: number,
	low: number,
	high: number,
): number {
	const intervals = chordToneSemitones(chord.quality);
	const interval = pickFrom(rng, intervals);
	const pc = (chord.root + interval) % 12;
	return nearestMidiWithPc(pc, center + intBetween(rng, -2, 2), low, high);
}

function pickSoloNote(rng: Random, chord: ChordSymbol, center: number): number {
	const target = pickChordTone(rng, chord, center, 69, 84);
	const roll = rng();
	if (roll < 0.2) {
		const enclosure = target + (rng() < 0.5 ? 1 : -1);
		if (enclosure >= 69 && enclosure <= 84) {
			return enclosure;
		}
	}
	if (roll < 0.3) {
		const passing = target + pickFrom(rng, [2, -2] as number[]);
		if (passing >= 69 && passing <= 84) {
			return passing;
		}
	}
	return target;
}

function writeDrums(
	rng: Random,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	formLength: number,
): void {
	const lastBar = allBars.length - 1;
	for (let bar = 0; bar < allBars.length; bar += 1) {
		if (bar === lastBar) {
			continue;
		}
		const barStart = bar * 4;
		for (let q = 0; q < 4; q += 1) {
			events.push({
				kind: "kick",
				time: barStart + q,
				velocity: q === 0 ? 0.5 : 0.42,
			});
		}
		const rideOffsets = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
		for (const offset of rideOffsets) {
			const onBeat = offset % 1 === 0;
			const beatIndex = Math.floor(offset);
			const backbeat = beatIndex === 1 || beatIndex === 3;
			events.push({
				kind: "hat",
				time: swingTime(barStart + offset),
				velocity: onBeat ? (backbeat ? 0.42 : 0.36) : 0.3,
			});
		}
		const positionInForm =
			((bar % formLength) + formLength) % formLength === formLength - 1;
		if (positionInForm && bar < lastBar - 1) {
			for (const offset of [2, 2.5, 3, 3.5]) {
				events.push({
					kind: "clap",
					time: swingTime(barStart + offset),
					velocity: 0.44,
				});
			}
			continue;
		}
		const roll = rng();
		if (roll < 0.25) {
			continue;
		}
		if (roll < 0.75) {
			events.push({
				kind: "clap",
				time: swingTime(barStart + pickFrom(rng, [0.5, 1.5, 2.5, 3.5])),
				velocity: 0.42,
			});
		} else {
			const first = pickFrom(rng, [0.5, 1.5, 2.5] as number[]);
			events.push({
				kind: "clap",
				time: swingTime(barStart + first),
				velocity: 0.42,
			});
			events.push({
				kind: "clap",
				time: swingTime(barStart + 3.5),
				velocity: 0.4,
			});
		}
	}
}

function writeFinalHit(
	events: MusicEvent[],
	allBars: ChordSymbol[],
	tonic: number,
	one: ChordSymbol | undefined,
): void {
	const finalBar = allBars.length - 1;
	const start = finalBar * 4;
	const bassMidi = nearestMidiWithPc(tonic, 34, 29, 48);
	const trumpetMidi = nearestMidiWithPc(tonic, 76, 69, 84);
	events.push({
		duration: 2.2,
		kind: "tone",
		midi: bassMidi,
		time: start,
		velocity: 0.65,
		voice: "bass",
	});
	const finalChord: ChordSymbol =
		one === undefined ? { quality: "maj7", root: tonic } : one;
	const voicing = uniqueSorted(
		chordToneSemitones(finalChord.quality)
			.slice(0, 3)
			.map((interval) =>
				nearestMidiWithPc((finalChord.root + interval) % 12, 65, 60, 72),
			),
	);
	for (const midi of voicing) {
		events.push({
			duration: 2.2,
			kind: "tone",
			midi,
			time: start,
			velocity: 0.55,
			voice: "lead",
		});
	}
	events.push({
		duration: 2.2,
		kind: "tone",
		midi: trumpetMidi,
		time: start,
		velocity: 0.6,
		voice: "trumpet",
	});
}

function clampMidi(midi: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, Math.round(midi)));
}

function average(values: readonly number[]): number {
	let total = 0;
	for (const value of values) {
		total += value;
	}
	return total / values.length;
}

function uniqueSorted(values: readonly number[]): number[] {
	return [...new Set(values)].sort((a, b) => a - b);
}
