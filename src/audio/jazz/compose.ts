import type { Composition, MusicEvent } from "../compositions";
import {
	createRandomSource,
	intBetween,
	pickFrom,
	type RandomSource,
	randomSeed,
} from "../rng";
import {
	buildArrangement,
	type ChordSymbol,
	chordToneSemitones,
	nearestMidiWithPc,
	pickTempo,
	pickTonic,
	swingTime,
} from "./theory";

const BASS_LOW = 29;
const BASS_HIGH = 48;
const COMP_LOW = 60;
const COMP_HIGH = 72;
const TRUMPET_LOW = 69;
const TRUMPET_HIGH = 84;

// Voice-leading centers: comp hovers around middle C, trumpet around the
// staff, climbing for the final-solo climax.
const COMP_ANCHOR = 66;
const HEAD_CENTER = 72;
const SOLO_CENTER = 74;
const CLIMAX_CENTER = 79;

export function composeJazz(seed: number = randomSeed()): Composition {
	const rng = createRandomSource(seed);
	const tempo = pickTempo(rng);
	const tonic = pickTonic(rng);
	const arrangement = buildArrangement(rng, tonic);
	const { bars } = arrangement;
	const beats = bars.length * 4;
	// Per-piece balance: bass tucked under trumpet, comp further back,
	// drums as timekeeper with feathered kick.
	const bassLift = 0.9 + rng() * 0.2;
	const compLift = 0.9 + rng() * 0.2;
	const trumpetLift = 0.9 + rng() * 0.2;
	const kickLift = 0.9 + rng() * 0.2;
	const hatLift = 0.9 + rng() * 0.2;
	const clapLift = 0.9 + rng() * 0.2;
	const bassRoots = planBassRoots(rng, bars);
	const events: MusicEvent[] = [];
	writeBass(rng, events, bars, bassRoots, bassLift);
	writeComp(rng, events, bars, compLift);
	writeTrumpet(
		rng,
		events,
		bars,
		arrangement.introBars,
		arrangement.formLength,
		arrangement.chorusCount,
		trumpetLift,
	);
	writeDrums(rng, events, bars, arrangement.formLength, {
		clap: clapLift,
		hat: hatLift,
		kick: kickLift,
	});
	writeFinalHit(events, bars, tonic, bassLift, compLift, trumpetLift);
	return { beats, events, tempo };
}

function planBassRoots(rng: RandomSource, bars: ChordSymbol[]): number[] {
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
	rng: RandomSource,
	events: MusicEvent[],
	bars: ChordSymbol[],
	roots: number[],
	lift: number,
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
		const fifth = clampMidi(root + 7);
		const third = clampMidi(root + thirdInterval);
		const beatThree = rng() < 0.5 ? third : fifth;
		const second =
			beatThree > root
				? clampMidi(root + intBetween(rng, 1, 2))
				: clampMidi(root - intBetween(rng, 1, 2));
		const approaches = [nextRoot + 1, nextRoot - 1, nextRoot + 2, nextRoot - 2];
		const viable = approaches.filter(
			(midi) => midi >= BASS_LOW && midi <= BASS_HIGH,
		);
		const approach = viable.length === 0 ? nextRoot : pickFrom(rng, viable);
		const times = [bar * 4, bar * 4 + 1, bar * 4 + 2, bar * 4 + 3];
		const midis = [root, second, beatThree, approach];
		for (let q = 0; q < 4; q += 1) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: midis[q] as number,
				time: times[q] as number,
				velocity: clampVelocity((q === 0 ? 0.42 : 0.38) * lift),
				voice: "bass",
			});
		}
	}
}

function writeComp(
	rng: RandomSource,
	events: MusicEvent[],
	bars: ChordSymbol[],
	lift: number,
): void {
	const lastBar = bars.length - 1;
	let center = COMP_ANCHOR;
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
			]);
		}
		for (const offset of offsets) {
			const voicing = buildVoicing(rng, chord, center);
			center = average(voicing);
			const time = swingTime(bar * 4 + offset);
			for (const midi of voicing) {
				events.push({
					duration: 0.7,
					kind: "tone",
					midi,
					time,
					velocity: clampVelocity(0.5 * lift),
					voice: "lead",
				});
			}
		}
	}
}

function buildVoicing(
	rng: RandomSource,
	chord: ChordSymbol,
	center: number,
): number[] {
	const thirdInterval = chord.quality === "min7" ? 3 : 4;
	const seventhInterval = chord.quality === "maj7" ? 11 : 10;
	const third = nearestMidiWithPc(
		(chord.root + thirdInterval) % 12,
		center,
		COMP_LOW,
		COMP_HIGH,
	);
	const seventh = nearestMidiWithPc(
		(chord.root + seventhInterval) % 12,
		center,
		COMP_LOW,
		COMP_HIGH,
	);
	const countRoll = rng();
	const extraChoices: number[] = [];
	if (countRoll < 0.15) {
		return uniqueSorted([third, seventh]);
	}
	const fifthPc = (chord.root + 7) % 12;
	const ninthPc = (chord.root + 2) % 12;
	if (rng() < 0.5) {
		extraChoices.push(nearestMidiWithPc(ninthPc, center, COMP_LOW, COMP_HIGH));
	} else {
		extraChoices.push(nearestMidiWithPc(fifthPc, center, COMP_LOW, COMP_HIGH));
	}
	if (countRoll > 0.85) {
		extraChoices.push(
			nearestMidiWithPc(chord.root, center, COMP_LOW, COMP_HIGH),
		);
	}
	return uniqueSorted([third, seventh, ...extraChoices]);
}

function writeTrumpet(
	rng: RandomSource,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	introBars: number,
	formLength: number,
	chorusCount: number,
	lift: number,
): void {
	for (let chorus = 0; chorus < chorusCount; chorus += 1) {
		const chorusStartBar = introBars + chorus * formLength;
		const isSolo = chorus > 0 && chorus < chorusCount - 1;
		const isFinalSolo = isSolo && chorus === chorusCount - 2;
		if (!isSolo) {
			writeHeadChorus(rng, events, allBars, chorusStartBar, formLength, lift);
		} else {
			writeSoloChorus(
				rng,
				events,
				allBars,
				chorusStartBar,
				formLength,
				isFinalSolo,
				lift,
			);
		}
	}
}

function writeHeadChorus(
	rng: RandomSource,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
	lift: number,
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
			const midi = pickChordTone(rng, chord, HEAD_CENTER);
			events.push({
				duration: offset % 1 === 0 ? 0.9 : 0.45,
				kind: "tone",
				midi,
				time: swingTime(beat),
				velocity: clampVelocity(0.62 * lift),
				voice: "trumpet",
			});
		}
	}
}

function writeSoloChorus(
	rng: RandomSource,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
	climax: boolean,
	lift: number,
): void {
	const center = climax ? CLIMAX_CENTER : SOLO_CENTER;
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
				velocity: clampVelocity((climax ? 0.66 : 0.6) * lift),
				voice: "trumpet",
			});
			beat += held ? 1 : step;
		}
		bar += phraseLen + 1;
	}
}

function pickChordTone(
	rng: RandomSource,
	chord: ChordSymbol,
	center: number,
): number {
	const intervals = chordToneSemitones(chord.quality);
	const interval = pickFrom(rng, intervals);
	const pc = (chord.root + interval) % 12;
	return nearestMidiWithPc(
		pc,
		center + intBetween(rng, -2, 2),
		TRUMPET_LOW,
		TRUMPET_HIGH,
	);
}

function pickSoloNote(
	rng: RandomSource,
	chord: ChordSymbol,
	center: number,
): number {
	const target = pickChordTone(rng, chord, center);
	const roll = rng();
	if (roll < 0.2) {
		const enclosure = target + (rng() < 0.5 ? 1 : -1);
		if (enclosure >= TRUMPET_LOW && enclosure <= TRUMPET_HIGH) {
			return enclosure;
		}
	}
	if (roll < 0.3) {
		const passing = target + pickFrom(rng, [2, -2]);
		if (passing >= TRUMPET_LOW && passing <= TRUMPET_HIGH) {
			return passing;
		}
	}
	return target;
}

function writeDrums(
	rng: RandomSource,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	formLength: number,
	lifts: { clap: number; hat: number; kick: number },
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
				velocity: clampVelocity((q === 0 ? 0.3 : 0.24) * lifts.kick),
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
				velocity: clampVelocity(
					(onBeat ? (backbeat ? 0.5 : 0.44) : 0.38) * lifts.hat,
				),
			});
		}
		if (bar % formLength === formLength - 1 && bar < lastBar - 1) {
			for (const offset of [2, 2.5, 3, 3.5]) {
				events.push({
					kind: "clap",
					time: swingTime(barStart + offset),
					velocity: clampVelocity(0.44 * lifts.clap),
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
				velocity: clampVelocity(0.42 * lifts.clap),
			});
		} else {
			const first = pickFrom(rng, [0.5, 1.5, 2.5]);
			events.push({
				kind: "clap",
				time: swingTime(barStart + first),
				velocity: clampVelocity(0.42 * lifts.clap),
			});
			events.push({
				kind: "clap",
				time: swingTime(barStart + 3.5),
				velocity: clampVelocity(0.4 * lifts.clap),
			});
		}
	}
}

function writeFinalHit(
	events: MusicEvent[],
	allBars: ChordSymbol[],
	tonic: number,
	bassLift: number,
	compLift: number,
	trumpetLift: number,
): void {
	const finalBar = allBars.length - 1;
	const start = finalBar * 4;
	const bassMidi = nearestMidiWithPc(tonic, 34, BASS_LOW, BASS_HIGH);
	const trumpetMidi = nearestMidiWithPc(tonic, 76, TRUMPET_LOW, TRUMPET_HIGH);
	events.push({
		duration: 2.2,
		kind: "tone",
		midi: bassMidi,
		time: start,
		velocity: clampVelocity(0.45 * bassLift),
		voice: "bass",
	});
	// The tag's closing tonic: the arrangement ends on V–I.
	const one = allBars[finalBar];
	if (one === undefined) {
		throw new Error("Jazz arrangement has no bars");
	}
	const voicing = uniqueSorted(
		chordToneSemitones(one.quality)
			.slice(0, 3)
			.map((interval) =>
				nearestMidiWithPc(
					(one.root + interval) % 12,
					COMP_ANCHOR - 1,
					COMP_LOW,
					COMP_HIGH,
				),
			),
	);
	for (const midi of voicing) {
		events.push({
			duration: 2.2,
			kind: "tone",
			midi,
			time: start,
			velocity: clampVelocity(0.55 * compLift),
			voice: "lead",
		});
	}
	events.push({
		duration: 2.2,
		kind: "tone",
		midi: trumpetMidi,
		time: start,
		velocity: clampVelocity(0.64 * trumpetLift),
		voice: "trumpet",
	});
}

function clampVelocity(velocity: number): number {
	return Math.min(1, Math.max(0.01, velocity));
}

function clampMidi(midi: number): number {
	return Math.min(BASS_HIGH, Math.max(BASS_LOW, Math.round(midi)));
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
