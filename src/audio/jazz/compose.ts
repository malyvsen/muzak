import { clampVelocity, wideLift } from "../balance";
import type { Composition, MusicEvent, TempoPoint } from "../compositions";
import {
	createRandomSource,
	createRng,
	intBetween,
	nextFloat,
	pickFrom,
	type RandomSource,
	randomSeed,
} from "../rng";
import {
	buildArrangement,
	type ChordSymbol,
	chordToneSemitones,
	JAZZ_TEMPO_MAX,
	type JazzArrangement,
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

interface JazzBalance {
	bass: number;
	clap: number;
	comp: number;
	hat: number;
	kick: number;
	trumpet: number;
}

interface JazzSections {
	breakBar: number;
	chorusCount: number;
	formLength: number;
	introBars: number;
	introKind: "pickup" | "trio" | "walkin";
	tagKind: "hit" | "pedal" | "turnaround";
}

// One short motive per piece: a rhythm cell plus chord-tone degree indices
// off the opening changes. Every head phrase derives from it, so the head
// reads as one tune stated, varied, and reprised instead of unrelated rolls.
interface HeadMotive {
	degrees: number[];
	offsets: number[];
}

export interface JazzResult extends Composition {
	headMotive: HeadMotive;
	sections: JazzSections;
}

export function composeJazz(seed: number = randomSeed()): JazzResult {
	const rng = createRandomSource(seed);
	const tempo = pickTempo(rng);
	const tonic = pickTonic(rng);
	const arrangement = buildArrangement(rng, tonic);
	const { bars } = arrangement;
	const beats = bars.length * 4;
	const balance: JazzBalance = {
		bass: wideLift(rng),
		comp: wideLift(rng),
		trumpet: wideLift(rng),
		kick: wideLift(rng),
		hat: wideLift(rng),
		clap: wideLift(rng),
	};
	const bassRoots = planBassRoots(rng, bars);
	const motive = composeHeadMotive(rng);
	const score = planScore(rng, arrangement);
	const events: MusicEvent[] = [];
	writeBass(rng, events, bars, bassRoots, balance, score);
	writeComp(rng, events, bars, balance, score);
	writeTrumpet(
		rng,
		events,
		bars,
		arrangement.introBars,
		arrangement.formLength,
		arrangement.chorusCount,
		balance,
		motive,
	);
	writeDrums(rng, events, bars, balance, score);
	writeFinalHit(events, bars, tonic, balance);
	const tempoMap = jazzTempoMap(seed, tempo, arrangement);
	return {
		beats,
		events,
		headMotive: motive,
		sections: {
			breakBar: score.breakBar,
			chorusCount: arrangement.chorusCount,
			formLength: arrangement.formLength,
			introBars: arrangement.introBars,
			introKind: score.introKind,
			tagKind: score.tagKind,
		},
		tempo,
		tempoMap,
	};
}

// Steady swing time first, feel second: nominal through the head-in and
// early solos, a barely-there excitement push behind the final solo only,
// straight back to nominal on the head-out downbeat, and a held tag
// downbeat resolving into the trailing silence. No development lift, no
// recap release, no whole-tag rallentando.
function jazzTempoMap(
	seed: number,
	tempo: number,
	arrangement: JazzArrangement,
): TempoPoint[] {
	const { introBars, formLength, chorusCount } = arrangement;
	const finalSoloStart = (introBars + (chorusCount - 2) * formLength) * 4;
	const headOutStart = (introBars + (chorusCount - 1) * formLength) * 4;
	const tagStart = (introBars + chorusCount * formLength) * 4;
	const finalBar = tagStart + 4;
	// Forked from the seed so note pitches and rhythms stay bit-stable.
	const fork = createRng((seed ^ 0x9e3779b9) >>> 0);
	const pushStep = nextFloat(fork);
	const push = 0.01 + pushStep.value * 0.01;
	const holdStep = nextFloat(pushStep.rng);
	const holdRatio = 0.8 + holdStep.value * 0.1;
	return [
		{ beat: 0, tempo },
		{ beat: finalSoloStart, tempo },
		{
			beat: finalSoloStart + (headOutStart - finalSoloStart) / 2,
			tempo: Math.min(tempo * (1 + push), JAZZ_TEMPO_MAX),
		},
		{ beat: headOutStart, tempo },
		{ beat: tagStart, tempo },
		{ beat: finalBar, tempo: tempo * holdRatio },
	];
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

// The rhythm-section arrangement: one intro character, one break slot, one
// turnaround figure, and one tag shape per piece, drawn before any note so
// every writer scores the same plan.
interface Score {
	breakBar: number;
	breakKind: "drop" | "stop";
	chorusCount: number;
	formLength: number;
	introBars: number;
	introKind: "pickup" | "trio" | "walkin";
	tagKind: "hit" | "pedal" | "turnaround";
	turnaroundKind: number;
}

const INTRO_KINDS = ["trio", "walkin", "pickup"] as const;
const TAG_KINDS = ["hit", "turnaround", "pedal"] as const;

function planScore(rng: RandomSource, arrangement: JazzArrangement): Score {
	const { introBars, formLength, chorusCount } = arrangement;
	const soloChorus = intBetween(rng, 1, chorusCount - 2);
	const breakBar =
		introBars + soloChorus * formLength + intBetween(rng, 2, formLength - 3);
	return {
		breakBar,
		breakKind: rng() < 0.5 ? "drop" : "stop",
		chorusCount,
		formLength,
		introBars,
		introKind: pickFrom(rng, INTRO_KINDS),
		tagKind: pickFrom(rng, TAG_KINDS),
		turnaroundKind: intBetween(rng, 0, 2),
	};
}

type SectionRole =
	| "intro"
	| "headIn"
	| "headOut"
	| "firstSolo"
	| "middleSolo"
	| "finalSolo"
	| "tagLead"
	| "tagHit";

function sectionRole(bar: number, score: Score, barCount: number): SectionRole {
	if (bar === barCount - 1) {
		return "tagHit";
	}
	if (bar === barCount - 2) {
		return "tagLead";
	}
	if (bar < score.introBars) {
		return "intro";
	}
	const chorus = Math.floor((bar - score.introBars) / score.formLength);
	if (chorus === 0) {
		return "headIn";
	}
	if (chorus === score.chorusCount - 1) {
		return "headOut";
	}
	const solo = soloRole(chorus, score.chorusCount);
	if (solo === "first") {
		return "firstSolo";
	}
	return solo === "final" ? "finalSolo" : "middleSolo";
}

// The consistent turnaround slot: the last bar of every chorus, where the
// rhythm section plays its per-piece figure into the next section.
function isTurnaroundBar(bar: number, score: Score, barCount: number): boolean {
	return (
		bar >= score.introBars &&
		bar < barCount - 2 &&
		(bar - score.introBars) % score.formLength === score.formLength - 1
	);
}

function writeBass(
	rng: RandomSource,
	events: MusicEvent[],
	bars: ChordSymbol[],
	roots: number[],
	balance: JazzBalance,
	score: Score,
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
		if (bar === score.breakBar) {
			if (score.breakKind === "stop") {
				events.push({
					duration: 0.9,
					kind: "tone",
					midi: root,
					time: bar * 4,
					velocity: clampVelocity(0.42 * balance.bass),
					voice: "bass",
				});
			}
			continue;
		}
		const role = sectionRole(bar, score, bars.length);
		if (role === "intro") {
			if (score.introKind === "pickup" && bar < score.introBars - 2) {
				continue;
			}
			if (score.introKind === "pickup") {
				emitBassPedal(events, bar, root, balance);
			} else {
				emitBassWalk(rng, events, bar, chord, root, nextRoot, balance);
			}
			continue;
		}
		if (role === "tagLead") {
			if (score.tagKind === "pedal") {
				emitBassPedal(events, bar, root, balance);
			} else if (score.tagKind === "turnaround") {
				emitBassHits(events, bar, root, balance);
			} else {
				emitBassWalk(rng, events, bar, chord, root, nextRoot, balance);
			}
			continue;
		}
		if (role === "headIn" || role === "headOut") {
			emitBassTwoFeel(events, bar, root, balance);
			continue;
		}
		if (isTurnaroundBar(bar, score, bars.length)) {
			emitBassTurnaround(
				rng,
				events,
				bar,
				chord,
				root,
				nextRoot,
				balance,
				score.turnaroundKind,
			);
			continue;
		}
		emitBassWalk(rng, events, bar, chord, root, nextRoot, balance);
	}
}

function emitBassWalk(
	rng: RandomSource,
	events: MusicEvent[],
	bar: number,
	chord: ChordSymbol,
	root: number,
	nextRoot: number,
	balance: JazzBalance,
): void {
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
			velocity: clampVelocity((q === 0 ? 0.42 : 0.38) * balance.bass),
			voice: "bass",
		});
	}
}

// Two-feel under head sections: root on one, fifth on three.
function emitBassTwoFeel(
	events: MusicEvent[],
	bar: number,
	root: number,
	balance: JazzBalance,
): void {
	const hits = [
		{ midi: root, time: bar * 4, velocity: 0.42 },
		{ midi: clampMidi(root + 7), time: bar * 4 + 2, velocity: 0.38 },
	];
	for (const hit of hits) {
		events.push({
			duration: 1.8,
			kind: "tone",
			midi: hit.midi,
			time: hit.time,
			velocity: clampVelocity(hit.velocity * balance.bass),
			voice: "bass",
		});
	}
}

function emitBassPedal(
	events: MusicEvent[],
	bar: number,
	root: number,
	balance: JazzBalance,
): void {
	for (let q = 0; q < 4; q += 1) {
		events.push({
			duration: 0.9,
			kind: "tone",
			midi: root,
			time: bar * 4 + q,
			velocity: clampVelocity((q === 0 ? 0.42 : 0.38) * balance.bass),
			voice: "bass",
		});
	}
}

// Short stabs for the tag turnaround: root and fifth, then out.
function emitBassHits(
	events: MusicEvent[],
	bar: number,
	root: number,
	balance: JazzBalance,
): void {
	const hits = [
		{ midi: root, time: bar * 4, velocity: 0.42 },
		{ midi: clampMidi(root + 7), time: bar * 4 + 2, velocity: 0.38 },
	];
	for (const hit of hits) {
		events.push({
			duration: 0.9,
			kind: "tone",
			midi: hit.midi,
			time: hit.time,
			velocity: clampVelocity(hit.velocity * balance.bass),
			voice: "bass",
		});
	}
}

function emitBassTurnaround(
	rng: RandomSource,
	events: MusicEvent[],
	bar: number,
	chord: ChordSymbol,
	root: number,
	nextRoot: number,
	balance: JazzBalance,
	kind: number,
): void {
	if (kind === 0) {
		emitBassWalk(rng, events, bar, chord, root, nextRoot, balance);
		return;
	}
	const approach =
		[nextRoot - 1, nextRoot + 1, nextRoot - 2, nextRoot + 2].find(
			(midi) => midi >= BASS_LOW && midi <= BASS_HIGH,
		) ?? nextRoot;
	if (kind === 1) {
		const midis = [root, root, root, approach];
		for (let q = 0; q < 4; q += 1) {
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: midis[q] as number,
				time: bar * 4 + q,
				velocity: clampVelocity((q === 0 ? 0.42 : 0.38) * balance.bass),
				voice: "bass",
			});
		}
		return;
	}
	const hits = [
		{ duration: 1.8, midi: root, time: bar * 4, velocity: 0.42 },
		{
			duration: 0.9,
			midi: clampMidi(root + 7),
			time: bar * 4 + 2,
			velocity: 0.38,
		},
		{ duration: 0.9, midi: approach, time: bar * 4 + 3, velocity: 0.38 },
	];
	for (const hit of hits) {
		events.push({
			duration: hit.duration,
			kind: "tone",
			midi: hit.midi,
			time: hit.time,
			velocity: clampVelocity(hit.velocity * balance.bass),
			voice: "bass",
		});
	}
}

function writeComp(
	rng: RandomSource,
	events: MusicEvent[],
	bars: ChordSymbol[],
	balance: JazzBalance,
	score: Score,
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
		if (bar === score.breakBar) {
			if (score.breakKind === "stop") {
				center = emitCompHit(rng, events, bar, chord, balance, center, [0]);
			}
			continue;
		}
		const role = sectionRole(bar, score, bars.length);
		if (role === "intro") {
			if (score.introKind === "trio") {
				center = emitTrioComp(rng, events, bar, chord, balance, center);
			} else if (score.introKind === "pickup" && bar >= score.introBars - 2) {
				center = emitCompHit(rng, events, bar, chord, balance, center, [0]);
			}
			continue;
		}
		if (role === "tagLead") {
			if (score.tagKind === "hit") {
				center = emitTrioComp(rng, events, bar, chord, balance, center);
			} else if (score.tagKind === "turnaround") {
				center = emitCompHit(rng, events, bar, chord, balance, center, [0, 2]);
			}
			continue;
		}
		if (isTurnaroundBar(bar, score, bars.length)) {
			const figure = TURNAROUND_COMP[score.turnaroundKind];
			if (figure === undefined) {
				throw new Error("Turnaround comp figure is missing");
			}
			center = emitCompHit(rng, events, bar, chord, balance, center, figure);
			continue;
		}
		if (role === "headIn") {
			const roll = rng();
			if (roll < 0.15) {
				continue;
			}
			const offsets =
				roll < 0.55 ? [pickFrom(rng, [0, 2, 2.5])] : pickFrom(rng, HEAD_HITS);
			center = emitCompHit(rng, events, bar, chord, balance, center, offsets);
			continue;
		}
		if (role === "headOut") {
			if (rng() < 0.45) {
				continue;
			}
			center = emitCompHit(rng, events, bar, chord, balance, center, [
				pickFrom(rng, [0, 1, 2, 2.5, 3]),
			]);
			continue;
		}
		if (role === "firstSolo") {
			if (rng() < 0.3) {
				continue;
			}
			center = emitCompHit(
				rng,
				events,
				bar,
				chord,
				balance,
				center,
				pickFrom(rng, EARLY_COMP),
			);
			continue;
		}
		if (role === "finalSolo") {
			if (rng() < 0.08) {
				continue;
			}
			center = emitCompHit(
				rng,
				events,
				bar,
				chord,
				balance,
				center,
				pickFrom(rng, FINAL_COMP),
			);
			continue;
		}
		center = emitTrioComp(rng, events, bar, chord, balance, center);
	}
}

// Punctuating hits behind the head, sparser behind the head-out reprise.
const HEAD_HITS = [
	[0, 1.5],
	[0, 2.5],
	[0.5, 2],
	[1, 2.5],
] as const;

// Sparser interactive syncopation behind early solos...
const EARLY_COMP = [
	[0.5, 2],
	[1, 2.5],
	[0.5, 1.5],
	[1, 2],
	[0.5, 1.5, 2.5],
] as const;

// ...busier behind the final solo.
const FINAL_COMP = [
	[0, 1.5, 2.5],
	[0.5, 2, 3],
	[1, 2, 3.5],
	[0, 2, 2.5],
	[0.5, 1.5, 2.5],
] as const;

// One turnaround figure per piece for the consistent form-end slot.
const TURNAROUND_COMP = [
	[0, 2.5],
	[0.5, 2],
	[0, 1.5, 2.5],
] as const;

function emitTrioComp(
	rng: RandomSource,
	events: MusicEvent[],
	bar: number,
	chord: ChordSymbol,
	balance: JazzBalance,
	center: number,
): number {
	const roll = rng();
	if (roll < 0.2) {
		return center;
	}
	const offsets =
		roll < 0.45
			? [pickFrom(rng, [0, 1, 2])]
			: pickFrom(rng, [
					[0, 1.5],
					[0, 2.5],
					[1, 2.5],
					[0.5, 2],
				]);
	return emitCompHit(rng, events, bar, chord, balance, center, offsets);
}

function emitCompHit(
	rng: RandomSource,
	events: MusicEvent[],
	bar: number,
	chord: ChordSymbol,
	balance: JazzBalance,
	center: number,
	offsets: readonly number[],
): number {
	let next = center;
	for (const offset of offsets) {
		const voicing = buildVoicing(rng, chord, next);
		next = average(voicing);
		const time = swingTime(bar * 4 + offset);
		for (const midi of voicing) {
			events.push({
				duration: 0.7,
				kind: "tone",
				midi,
				time,
				velocity: clampVelocity(0.5 * balance.comp),
				voice: "lead",
			});
		}
	}
	return next;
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
	balance: JazzBalance,
	motive: HeadMotive,
): void {
	for (let chorus = 0; chorus < chorusCount; chorus += 1) {
		const chorusStartBar = introBars + chorus * formLength;
		const isSolo = chorus > 0 && chorus < chorusCount - 1;
		if (!isSolo) {
			writeHeadChorus(
				events,
				allBars,
				chorusStartBar,
				formLength,
				balance,
				motive,
				chorus === chorusCount - 1 ? "reprise" : "plain",
			);
		} else {
			writeSoloChorus(
				rng,
				events,
				allBars,
				chorusStartBar,
				formLength,
				soloRole(chorus, chorusCount),
				balance,
				motive,
			);
		}
	}
}

// The head states one motive in the first phrase, sequences and
// rhythmic-varies it across A sections (alternate statements drop the tail),
// contrasts it on the bridge and turnaround (sparser mirrored shape with a
// held arrival), and reprises it varied on the head-out: same rhythm with a
// new ending in the closing phrase. Phrase shapes are deterministic given
// the motive, so head-in and head-out share DNA by construction.
function writeHeadChorus(
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
	balance: JazzBalance,
	motive: HeadMotive,
	closing: "plain" | "reprise",
): void {
	for (let group = 0; group < formLength; group += 2) {
		const bar = chorusStartBar + group;
		const isLast = group === formLength - 2;
		const isBridge = formLength === 32 && group >= 16 && group < 24;
		if (closing === "reprise" && isLast) {
			emitMotivePhrase(events, allBars, bar, balance, {
				center: HEAD_CENTER,
				degrees: repriseEnding(motive.degrees),
				holdLast: false,
				offsets: motive.offsets,
			});
		} else if (isBridge || isLast) {
			const keep = Math.max(2, Math.floor(motive.offsets.length / 2));
			emitMotivePhrase(events, allBars, bar, balance, {
				center: HEAD_CENTER,
				degrees: motive.degrees.slice(0, keep).map((degree) => 3 - degree),
				holdLast: true,
				offsets: motive.offsets.slice(0, keep),
			});
		} else if ((group / 2) % 2 === 1) {
			emitMotivePhrase(events, allBars, bar, balance, {
				center: HEAD_CENTER,
				degrees: motive.degrees.slice(0, -1),
				holdLast: false,
				offsets: motive.offsets.slice(0, -1),
			});
		} else {
			emitMotivePhrase(events, allBars, bar, balance, {
				center: HEAD_CENTER,
				degrees: motive.degrees,
				holdLast: false,
				offsets: motive.offsets,
			});
		}
	}
}

// Same rhythm, new ending: keep the motive's drive, resolve differently.
// Both replaced degrees differ by construction, so the reprise never
// lands note-identical to the head-in turnaround.
function repriseEnding(degrees: number[]): number[] {
	const third = degrees[degrees.length - 2];
	const last = degrees[degrees.length - 1];
	if (third === undefined || last === undefined) {
		throw new Error("Head motive has no closing degrees");
	}
	return [...degrees.slice(0, -2), (third + 1) % 4, last === 0 ? 1 : 0];
}

function emitMotivePhrase(
	events: MusicEvent[],
	allBars: ChordSymbol[],
	bar: number,
	balance: JazzBalance,
	phrase: {
		center: number;
		degrees: number[];
		holdLast: boolean;
		offsets: number[];
	},
): void {
	const last = phrase.offsets.length - 1;
	for (let index = 0; index <= last; index += 1) {
		const offset = phrase.offsets[index];
		const degree = phrase.degrees[index];
		if (offset === undefined || degree === undefined) {
			throw new Error("Head motive offsets and degrees diverge");
		}
		const chord = allBars[bar];
		if (chord === undefined) {
			continue;
		}
		events.push({
			duration:
				phrase.holdLast && index === last ? 1.8 : offset % 1 === 0 ? 0.9 : 0.45,
			kind: "tone",
			midi: realizeMotiveNote(chord, degree, phrase.center),
			time: swingTime(bar * 4 + offset),
			velocity: clampVelocity(0.62 * balance.trumpet),
			voice: "trumpet",
		});
	}
}

function realizeMotiveNote(
	chord: ChordSymbol,
	degree: number,
	center: number,
): number {
	const intervals = chordToneSemitones(chord.quality);
	const interval = intervals[degree % intervals.length];
	if (interval === undefined) {
		throw new Error("Chord has no tone at degree");
	}
	return nearestMidiWithPc(
		(chord.root + interval) % 12,
		center,
		TRUMPET_LOW,
		TRUMPET_HIGH,
	);
}

// One rhythm cell per piece from the swung-eighth grid, always opening on
// the downbeat; degrees index the opening chord tones so the line sits in
// the changes from its first statement.
function composeHeadMotive(rng: RandomSource): HeadMotive {
	const count = intBetween(rng, 4, 6);
	const pool = [0.5, 1, 1.5, 2, 2.5, 3, 3.5];
	const offsets = [0];
	while (offsets.length < count) {
		const picked = pool.splice(Math.floor(rng() * pool.length), 1)[0];
		if (picked === undefined) {
			throw new Error("Motive rhythm pool ran dry");
		}
		offsets.push(picked);
	}
	offsets.sort((a, b) => a - b);
	const degrees = [0];
	for (let index = 1; index < count; index += 1) {
		degrees.push(intBetween(rng, 0, 3));
	}
	return { degrees, offsets };
}

// One story across the solo choruses: the first stays close to the head
// motive (sparse, mid-register, mostly chord tones), later choruses develop
// it (denser, higher, more chromatic), the final peaks, then leaves a
// breath bar so the head-out return lands.
type SoloRole = "first" | "middle" | "final";

function soloRole(chorus: number, chorusCount: number): SoloRole {
	if (chorus === 1 && chorus < chorusCount - 2) {
		return "first";
	}
	if (chorus === chorusCount - 2 && chorus > 1) {
		return "final";
	}
	return "middle";
}

interface SoloVoice {
	center: number;
	enclosureRate: number;
	passingRate: number;
	restRate: number;
	velocity: number;
}

function soloVoice(role: SoloRole): SoloVoice {
	if (role === "first") {
		return {
			center: HEAD_CENTER,
			enclosureRate: 0.08,
			passingRate: 0.03,
			restRate: 0.3,
			velocity: 0.6,
		};
	}
	if (role === "final") {
		return {
			center: CLIMAX_CENTER,
			enclosureRate: 0.3,
			passingRate: 0.15,
			restRate: 0.06,
			velocity: 0.66,
		};
	}
	return {
		center: SOLO_CENTER,
		enclosureRate: 0.2,
		passingRate: 0.1,
		restRate: 0.16,
		velocity: 0.6,
	};
}

function writeSoloChorus(
	rng: RandomSource,
	events: MusicEvent[],
	allBars: ChordSymbol[],
	chorusStartBar: number,
	formLength: number,
	role: SoloRole,
	balance: JazzBalance,
	motive: HeadMotive,
): void {
	const voice = soloVoice(role);
	// The final solo leaves its turnaround bar empty: a breath before the
	// head-out, and room for the rhythm-section turnaround figure.
	const soloBars = role === "final" ? formLength - 1 : formLength;
	let bar = 0;
	let motiveIndex = 0;
	while (bar < soloBars) {
		const phraseLen = Math.min(soloBars - bar, intBetween(rng, 2, 4));
		let beat = (chorusStartBar + bar) * 4;
		const phraseEnd = beat + phraseLen * 4;
		while (beat < phraseEnd - 0.25) {
			if (rng() < voice.restRate) {
				beat += 0.5;
				continue;
			}
			const barIndex = Math.floor(beat / 4);
			const chord = allBars[barIndex];
			if (chord === undefined) {
				break;
			}
			let midi: number;
			if (role === "first" && rng() < 0.4) {
				const degree = motive.degrees[motiveIndex % motive.degrees.length];
				if (degree === undefined) {
					throw new Error("Head motive has no degrees");
				}
				motiveIndex += 1;
				midi = realizeMotiveNote(chord, degree, voice.center);
			} else {
				midi = pickSoloNote(rng, chord, voice.center, voice);
			}
			const held = rng() < 0.1;
			const step = rng() < 0.7 ? 0.5 : 1;
			events.push({
				duration: held ? 1.8 : step === 1 ? 0.9 : 0.45,
				kind: "tone",
				midi,
				time: swingTime(beat),
				velocity: clampVelocity(voice.velocity * balance.trumpet),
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
	color: { enclosureRate: number; passingRate: number },
): number {
	const target = pickChordTone(rng, chord, center);
	const roll = rng();
	if (roll < color.enclosureRate) {
		const enclosure = target + (rng() < 0.5 ? 1 : -1);
		if (enclosure >= TRUMPET_LOW && enclosure <= TRUMPET_HIGH) {
			return enclosure;
		}
	}
	if (roll < color.enclosureRate + color.passingRate) {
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
	balance: JazzBalance,
	score: Score,
): void {
	const lastBar = allBars.length - 1;
	for (let bar = 0; bar < allBars.length; bar += 1) {
		if (bar === lastBar) {
			continue;
		}
		const barStart = bar * 4;
		const role = sectionRole(bar, score, allBars.length);
		if (bar === score.breakBar) {
			if (score.breakKind === "stop") {
				emitKick(events, barStart, 0, balance);
			}
		} else if (role === "tagLead" && score.tagKind === "pedal") {
			// Feathered kick drops out under the pedal.
		} else {
			for (let q = 0; q < 4; q += 1) {
				emitKick(events, barStart, q, balance);
			}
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
					(onBeat ? (backbeat ? 0.5 : 0.44) : 0.38) * balance.hat,
				),
			});
		}
		if (bar === score.breakBar) {
			emitClaps(
				events,
				barStart,
				score.breakKind === "stop" ? [0, 2.5, 3, 3.5] : [1, 2, 2.5, 3, 3.5],
				balance,
			);
			continue;
		}
		if (isTurnaroundBar(bar, score, allBars.length)) {
			const figure = TURNAROUND_FILLS[score.turnaroundKind];
			if (figure === undefined) {
				throw new Error("Turnaround drum figure is missing");
			}
			emitClaps(events, barStart, figure, balance);
			continue;
		}
		if (role === "intro") {
			if (score.introKind === "walkin") {
				emitClaps(events, barStart, [1, 3], balance);
			} else if (score.introKind === "pickup") {
				emitClaps(events, barStart, [0, 1, 2, 3], balance);
			} else {
				emitNormalClap(rng, events, barStart, balance);
			}
			continue;
		}
		if (role === "tagLead") {
			if (score.tagKind === "hit") {
				emitClaps(events, barStart, [2.5], balance);
			} else if (score.tagKind === "turnaround") {
				emitClaps(events, barStart, [0, 2], balance);
			}
			continue;
		}
		emitNormalClap(rng, events, barStart, balance);
	}
}

const TURNAROUND_FILLS = [
	[2, 2.5, 3, 3.5],
	[1.5, 2.5, 3, 3.5],
	[2, 3, 3.5],
] as const;

function emitKick(
	events: MusicEvent[],
	barStart: number,
	beat: number,
	balance: JazzBalance,
): void {
	events.push({
		kind: "kick",
		time: barStart + beat,
		velocity: clampVelocity((beat === 0 ? 0.3 : 0.24) * balance.kick),
	});
}

function emitClaps(
	events: MusicEvent[],
	barStart: number,
	offsets: readonly number[],
	balance: JazzBalance,
): void {
	for (const offset of offsets) {
		events.push({
			kind: "clap",
			time: swingTime(barStart + offset),
			velocity: clampVelocity(0.44 * balance.clap),
		});
	}
}

function emitNormalClap(
	rng: RandomSource,
	events: MusicEvent[],
	barStart: number,
	balance: JazzBalance,
): void {
	const roll = rng();
	if (roll < 0.25) {
		return;
	}
	if (roll < 0.75) {
		events.push({
			kind: "clap",
			time: swingTime(barStart + pickFrom(rng, [0.5, 1.5, 2.5, 3.5])),
			velocity: clampVelocity(0.42 * balance.clap),
		});
	} else {
		const first = pickFrom(rng, [0.5, 1.5, 2.5]);
		events.push({
			kind: "clap",
			time: swingTime(barStart + first),
			velocity: clampVelocity(0.42 * balance.clap),
		});
		events.push({
			kind: "clap",
			time: swingTime(barStart + 3.5),
			velocity: clampVelocity(0.4 * balance.clap),
		});
	}
}

function writeFinalHit(
	events: MusicEvent[],
	allBars: ChordSymbol[],
	tonic: number,
	balance: JazzBalance,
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
		velocity: clampVelocity(0.45 * balance.bass),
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
			velocity: clampVelocity(0.55 * balance.comp),
			voice: "lead",
		});
	}
	events.push({
		duration: 2.2,
		kind: "tone",
		midi: trumpetMidi,
		time: start,
		velocity: clampVelocity(0.64 * balance.trumpet),
		voice: "trumpet",
	});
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
