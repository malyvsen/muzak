import { clampVelocity, wideLift } from "../balance";
import type { Composition, MusicEvent } from "../compositions";
import {
	createRandomSource,
	intBetween,
	pickFrom,
	type RandomSource,
	randomSeed,
} from "../rng";
import {
	chordIntervals,
	composeProgression,
	composeVintageLoop,
	degreeRootOffset,
	diatonicStepsBetween,
	liftedTonicPc,
	nearestScaleTone,
	type PopKey,
	pickKey,
	pickTempo,
	spellChord,
	spellVintageChord,
	transposeDiatonic,
	voicePianoChord,
} from "./theory";

interface PopSection {
	bars: number;
	beats: number;
	name:
		| "bridge"
		| "chorus"
		| "final"
		| "intro"
		| "outro"
		| "prechorus"
		| "verse";
	startBeat: number;
}

export interface PopPiece extends Composition {
	key: PopKey;
	sections: PopSection[];
}

interface ChordSlot {
	ache?: boolean;
	degree: number;
	length: number;
	lift?: boolean;
	start: number;
}

interface PopBalance {
	bass: number;
	clap: number;
	hat: number;
	kick: number;
	lead: number;
	pad: number;
}

// Songwriter order: key/tempo → form → harmony → bass → piano → melody → groove.
export function composePopPiece(seed: number = randomSeed()): PopPiece {
	const rng = createRandomSource(seed);
	const key = pickKey(rng);
	const tempo = pickTempo(rng);
	const sections = composeForm(rng);
	const beats = sections.reduce((sum, section) => sum + section.beats, 0);
	const slots = composeHarmony(rng, key, sections);
	const balance: PopBalance = {
		bass: wideLift(rng),
		pad: wideLift(rng),
		lead: wideLift(rng),
		kick: wideLift(rng),
		clap: wideLift(rng),
		hat: wideLift(rng),
	};
	const events: MusicEvent[] = [];
	pushBass(key, slots, sections, events, balance);
	pushPad(key, slots, sections, events, balance);
	pushMelody(rng, key, slots, sections, beats, events, balance);
	pushCounter(rng, key, slots, sections, events, balance);
	pushGroove(sections, events, balance);
	events.sort((a, b) => a.time - b.time);
	return { beats, events, key, sections, tempo };
}

function composeForm(rng: RandomSource): PopSection[] {
	const introBars = intBetween(rng, 1, 2);
	const verseBars = intBetween(rng, 6, 8);
	const prechorusBars = 4;
	const chorusBars = 8;
	const bridgeBars = 4;
	const finalBars = 8;
	const outroBars = 1;
	const specs: { bars: number; name: PopSection["name"] }[] = [
		{ bars: introBars, name: "intro" },
		{ bars: verseBars, name: "verse" },
		{ bars: prechorusBars, name: "prechorus" },
		{ bars: chorusBars, name: "chorus" },
		{ bars: bridgeBars, name: "bridge" },
		{ bars: finalBars, name: "final" },
		{ bars: outroBars, name: "outro" },
	];
	let startBeat = 0;
	return specs.map((spec) => {
		const section: PopSection = {
			bars: spec.bars,
			beats: spec.bars * 4,
			name: spec.name,
			startBeat,
		};
		startBeat += section.beats;
		return section;
	});
}

function composeHarmony(
	rng: RandomSource,
	key: PopKey,
	sections: PopSection[],
): ChordSlot[] {
	const slots: ChordSlot[] = [];
	let refrainLoop: { acheIndex: number; degrees: number[] } | null = null;
	for (const section of sections) {
		if (section.name === "outro") {
			const cadence = [5, 1];
			const each = section.beats / cadence.length;
			cadence.forEach((degree, index) => {
				slots.push({
					degree,
					length: each,
					lift: true,
					start: section.startBeat + index * each,
				});
			});
			continue;
		}
		if (section.name === "intro" || section.name === "verse") {
			const progression = composeProgression(rng, key.mode, section.bars);
			progression.forEach((degree, index) => {
				slots.push({ degree, length: 4, start: section.startBeat + index * 4 });
			});
			continue;
		}
		if (section.name === "prechorus") {
			const head = composeProgression(rng, key.mode, 3);
			const progression = [...head, 5];
			progression.forEach((degree, index) => {
				slots.push({ degree, length: 4, start: section.startBeat + index * 4 });
			});
			continue;
		}
		if (section.name === "bridge") {
			const middle = pickFrom(
				rng,
				key.mode === "major" ? [4, 6, 2] : [6, 3, 4],
			);
			[1, middle, 5, 6].forEach((degree, index) => {
				slots.push({ degree, length: 4, start: section.startBeat + index * 4 });
			});
			continue;
		}
		if (refrainLoop === null) {
			refrainLoop = composeVintageLoop(rng, key.mode, section.bars * 2);
		}
		const loop = refrainLoop;
		loop.degrees.forEach((degree, index) => {
			slots.push({
				ache: index === loop.acheIndex,
				degree,
				length: 2,
				lift: section.name === "final",
				start: section.startBeat + index * 2,
			});
		});
	}
	return slots;
}

function bassRootForSlot(key: PopKey, slot: ChordSlot): number {
	const tonicPc = slot.lift === true ? liftedTonicPc(key.tonicPc) : key.tonicPc;
	if (slot.ache === true) {
		if (key.mode === "major") {
			return 36 + ((tonicPc + 10) % 12);
		}
		return 36 + ((tonicPc + 5) % 12);
	}
	if (key.mode === "minor" && slot.degree === 7) {
		return 36 + ((tonicPc + 10) % 12);
	}
	return 36 + ((tonicPc + degreeRootOffset(key.mode, slot.degree)) % 12);
}

function bassFifth(key: PopKey, slot: ChordSlot, root: number): number {
	if (slot.ache === true) {
		return root + 7;
	}
	if (key.mode === "minor" && slot.degree === 7) {
		return root + 7;
	}
	return root + (chordIntervals(key.mode, slot.degree)[2] as number);
}

function sectionGain(name: PopSection["name"]): number {
	switch (name) {
		case "intro":
			return 0.85;
		case "verse":
			return 0.9;
		case "prechorus":
			return 1.0;
		case "chorus":
			return 1.1;
		case "bridge":
			return 0.85;
		case "final":
			return 1.2;
		case "outro":
			return 1.0;
	}
}

function pushBass(
	key: PopKey,
	slots: ChordSlot[],
	sections: PopSection[],
	events: MusicEvent[],
	balance: PopBalance,
): void {
	const sectionOf = (start: number): PopSection => {
		for (const section of sections) {
			if (
				start >= section.startBeat &&
				start < section.startBeat + section.beats
			) {
				return section;
			}
		}
		return sections[sections.length - 1] as PopSection;
	};
	slots.forEach((slot, slotIndex) => {
		const root = bassRootForSlot(key, slot);
		// The fifth follows the chord quality so diminished chords keep
		// their flat fifth instead of a chromatic perfect one; borrowed
		// ache and natural minor VII are major with a perfect fifth.
		const fifth = bassFifth(key, slot, root);
		const isLast = slotIndex === slots.length - 1;
		const section = sectionOf(slot.start);
		const kind = section.name;
		const gain = sectionGain(kind);
		if (isLast) {
			const tonic =
				slot.lift === true
					? 36 + (liftedTonicPc(key.tonicPc) % 12)
					: tonicBass(key);
			events.push({
				duration: Math.max(1, slot.length),
				kind: "tone",
				midi: tonic,
				time: slot.start,
				velocity: clampVelocity(0.58 * balance.bass * gain),
				voice: "bass",
			});
			return;
		}
		if (kind === "chorus") {
			for (let offset = 0; offset < slot.length; offset += 0.5) {
				const step = Math.round(offset * 2) % 4;
				const midi =
					step === 0
						? root
						: step === 1
							? fifth
							: step === 2
								? root + 12
								: fifth;
				events.push({
					duration: 0.4,
					kind: "tone",
					midi: Math.min(midi, 60),
					time: slot.start + offset,
					velocity: clampVelocity(
						(step === 0 ? 0.46 : 0.36) * balance.bass * gain,
					),
					voice: "bass",
				});
			}
			return;
		}
		if (kind === "final") {
			for (let offset = 0; offset < slot.length - 0.01; offset += 0.25) {
				const step = Math.round(offset * 4) % 8;
				const midi =
					step === 0
						? root
						: step === 1
							? fifth
							: step === 2
								? root + 12
								: step === 3
									? fifth
									: step === 4
										? root + 12
										: step === 5
											? fifth
											: step === 6
												? root
												: fifth;
				events.push({
					duration: 0.22,
					kind: "tone",
					midi: Math.min(midi, 60),
					time: slot.start + offset,
					velocity: clampVelocity(
						(step % 4 === 0 ? 0.48 : 0.38) * balance.bass * gain,
					),
					voice: "bass",
				});
			}
			return;
		}
		if (kind === "prechorus") {
			const barIndex = Math.round((slot.start - section.startBeat) / 4);
			const base =
				barIndex === 0
					? 0.42
					: barIndex === 1
						? 0.46
						: barIndex === 2
							? 0.5
							: 0.54;
			if (barIndex === 0) {
				events.push({
					duration: 3.6,
					kind: "tone",
					midi: root,
					time: slot.start,
					velocity: clampVelocity(base * balance.bass * gain),
					voice: "bass",
				});
				return;
			}
			if (barIndex === 1) {
				events.push({
					duration: 1.8,
					kind: "tone",
					midi: root,
					time: slot.start,
					velocity: clampVelocity(base * balance.bass * gain),
					voice: "bass",
				});
				events.push({
					duration: 1.8,
					kind: "tone",
					midi: Math.min(fifth, 60),
					time: slot.start + 2,
					velocity: clampVelocity(0.44 * balance.bass * gain),
					voice: "bass",
				});
				return;
			}
			if (barIndex === 2) {
				const pattern = [root, fifth, root + 12, fifth];
				pattern.forEach((midi, index) => {
					events.push({
						duration: 0.9,
						kind: "tone",
						midi: Math.min(midi, 60),
						time: slot.start + index,
						velocity: clampVelocity(
							(index === 0 ? base : 0.48) * balance.bass * gain,
						),
						voice: "bass",
					});
				});
				return;
			}
			const pattern = [root, fifth, root + 12, fifth, root + 12, fifth];
			pattern.forEach((midi, index) => {
				events.push({
					duration: 0.4,
					kind: "tone",
					midi: Math.min(midi, 60),
					time: slot.start + index * 0.5,
					velocity: clampVelocity(base * balance.bass * gain),
					voice: "bass",
				});
			});
			return;
		}
		if (kind === "bridge") {
			const barIndex = Math.round((slot.start - section.startBeat) / 4);
			if (barIndex < 3) {
				events.push({
					duration: 3.6,
					kind: "tone",
					midi: root,
					time: slot.start,
					velocity: clampVelocity(0.42 * balance.bass * gain),
					voice: "bass",
				});
				return;
			}
			const pattern = [root, fifth, root + 12];
			pattern.forEach((midi, index) => {
				events.push({
					duration: 0.9,
					kind: "tone",
					midi: Math.min(midi, 60),
					time: slot.start + index,
					velocity: clampVelocity((0.46 + index * 0.04) * balance.bass * gain),
					voice: "bass",
				});
			});
			return;
		}
		events.push({
			duration: Math.min(1.8, slot.length - 0.2),
			kind: "tone",
			midi: root,
			time: slot.start,
			velocity: clampVelocity(
				(kind === "intro" ? 0.46 : 0.48) * balance.bass * gain,
			),
			voice: "bass",
		});
		if (slot.length >= 4) {
			events.push({
				duration: 1.8,
				kind: "tone",
				midi: Math.min(fifth, 60),
				time: slot.start + 2,
				velocity: clampVelocity(0.38 * balance.bass * gain),
				voice: "bass",
			});
		}
	});
}

function tonicBass(key: PopKey): number {
	return 36 + (key.tonicPc % 12);
}

function pushPad(
	key: PopKey,
	slots: ChordSlot[],
	sections: PopSection[],
	events: MusicEvent[],
	balance: PopBalance,
): void {
	const tonicMid = 60 + (key.tonicPc % 12);
	const sectionOf = (start: number): PopSection => {
		for (const section of sections) {
			if (
				start >= section.startBeat &&
				start < section.startBeat + section.beats
			) {
				return section;
			}
		}
		return sections[sections.length - 1] as PopSection;
	};
	const slotSectionBar = (section: PopSection, start: number): number =>
		Math.round((start - section.startBeat) / 4);
	for (const slot of slots) {
		const section = sectionOf(slot.start);
		const gain = sectionGain(section.name);
		const tonic = slot.lift === true ? tonicMid + 2 : tonicMid;
		const isRefrain = section.name === "chorus" || section.name === "final";
		if (isRefrain) {
			const tones = spellVintageChord(tonic, key.mode, slot.degree, {
				ache: slot.ache === true,
				seventh: true,
			});
			const voiced = voicePianoChord(tones);
			events.push({
				duration: 0.45,
				kind: "tone",
				midi: voiced[0] as number,
				time: slot.start,
				velocity: clampVelocity(0.45 * balance.pad * gain),
				voice: "pad",
			});
			for (const midi of voiced.slice(1)) {
				events.push({
					duration: 0.45,
					kind: "tone",
					midi,
					time: slot.start,
					velocity: clampVelocity(0.43 * balance.pad * gain),
					voice: "pad",
				});
			}
			const cycle = voiced.length;
			for (let offset = 0.5; offset < slot.length - 0.01; offset += 0.5) {
				const midi = voiced[Math.round(offset * 2) % cycle] as number;
				events.push({
					duration: 0.4,
					kind: "tone",
					midi,
					time: slot.start + offset,
					velocity: clampVelocity(0.34 * balance.pad * gain),
					voice: "pad",
				});
			}
			continue;
		}
		if (section.name === "verse") {
			const tones = spellVintageChord(tonic, key.mode, slot.degree);
			const voiced = voicePianoChord(tones);
			for (const offset of [0, 2]) {
				for (const [index, midi] of voiced.entries()) {
					events.push({
						duration: 0.4,
						kind: "tone",
						midi,
						time: slot.start + offset,
						velocity: clampVelocity(
							(index === 0 ? 0.38 : 0.36) * balance.pad * gain,
						),
						voice: "pad",
					});
				}
			}
			continue;
		}
		if (section.name === "prechorus") {
			const bar = slotSectionBar(section, slot.start);
			const isLastBar = bar === section.bars - 1;
			const tones = spellVintageChord(tonic, key.mode, slot.degree, {
				seventh: isLastBar,
			});
			const voiced = voicePianoChord(tones);
			const offsets = isLastBar ? [0, 1, 2] : [0, 1, 2, 3];
			for (const offset of offsets) {
				for (const [index, midi] of voiced.entries()) {
					events.push({
						duration: 0.38,
						kind: "tone",
						midi,
						time: slot.start + offset,
						velocity: clampVelocity(
							(0.4 + bar * 0.03 + (index === 0 ? 0.02 : 0)) *
								balance.pad *
								gain,
						),
						voice: "pad",
					});
				}
			}
			continue;
		}
		if (section.name === "bridge") {
			const bar = slotSectionBar(section, slot.start);
			const isLastBar = bar === section.bars - 1;
			const tones = spellVintageChord(tonic, key.mode, slot.degree);
			const voiced = voicePianoChord(tones);
			const duration = isLastBar ? 2.7 : Math.max(0.5, slot.length - 0.3);
			for (const [index, midi] of voiced.entries()) {
				events.push({
					duration,
					kind: "tone",
					midi,
					time: slot.start,
					velocity: clampVelocity(
						(index === 0 ? 0.36 : 0.34) * balance.pad * gain,
					),
					voice: "pad",
				});
			}
			continue;
		}
		const tones = spellVintageChord(tonic, key.mode, slot.degree);
		const voiced = voicePianoChord(tones);
		events.push({
			duration: Math.max(0.5, slot.length - 0.3),
			kind: "tone",
			midi: voiced[0] as number,
			time: slot.start,
			velocity: clampVelocity(0.38 * balance.pad * gain),
			voice: "pad",
		});
		for (const midi of voiced.slice(1)) {
			events.push({
				duration: Math.max(0.5, slot.length - 0.3),
				kind: "tone",
				midi,
				time: slot.start,
				velocity: clampVelocity(0.36 * balance.pad * gain),
				voice: "pad",
			});
		}
	}
	for (const section of sections) {
		if (section.name !== "intro" && section.name !== "verse") {
			continue;
		}
		const end = section.startBeat + section.beats;
		const next = slots.find((slot) => slot.start >= end);
		if (next === undefined) {
			continue;
		}
		const target = voicePianoChord(
			spellChord(tonicMid, key.mode, next.degree),
		)[0] as number;
		// Diatonic approach into the next section instead of chromatic steps.
		events.push({
			duration: 0.4,
			kind: "tone",
			midi: nearestScaleTone(
				tonicMid,
				key.mode,
				transposeDiatonic(tonicMid, key.mode, target, -2),
				60,
				91,
			),
			time: end - 1,
			velocity: clampVelocity(0.34 * balance.pad * sectionGain(section.name)),
			voice: "pad",
		});
		events.push({
			duration: 0.4,
			kind: "tone",
			midi: nearestScaleTone(
				tonicMid,
				key.mode,
				transposeDiatonic(tonicMid, key.mode, target, -1),
				60,
				91,
			),
			time: end - 0.5,
			velocity: clampVelocity(0.36 * balance.pad * sectionGain(section.name)),
			voice: "pad",
		});
	}
}

function tonicInWindow(tonicPc: number, low: number, high: number): number {
	for (let midi = low; midi <= high; midi += 1) {
		if (((midi % 12) + 12) % 12 === ((tonicPc % 12) + 12) % 12) {
			return midi;
		}
	}
	throw new Error(`No tonic pitch in ${low}–${high}`);
}

function pushMelody(
	rng: RandomSource,
	key: PopKey,
	slots: ChordSlot[],
	sections: PopSection[],
	beats: number,
	events: MusicEvent[],
	balance: PopBalance,
): void {
	const tonicRef = 60 + (key.tonicPc % 12);
	const liftedRef = tonicRef + 2;
	const liftedPc = liftedTonicPc(key.tonicPc);
	const low = 72;
	const high = 84;
	const verse = sections.find((section) => section.name === "verse");
	const prechorus = sections.find((section) => section.name === "prechorus");
	const chorus = sections.find((section) => section.name === "chorus");
	const bridge = sections.find((section) => section.name === "bridge");
	const final = sections.find((section) => section.name === "final");
	const outro = sections[sections.length - 1] as PopSection;
	const slotAt = (time: number): ChordSlot | undefined => {
		for (const slot of slots) {
			if (time >= slot.start && time < slot.start + slot.length) {
				return slot;
			}
		}
		return undefined;
	};
	const chordToneNear = (
		time: number,
		near: number,
		tonic: number = tonicRef,
	): number => {
		const slot = slotAt(time);
		const root = slot?.lift === true ? liftedRef : tonic;
		const degree = slot?.degree ?? 1;
		const ache = slot?.ache === true;
		const tones = spellVintageChord(root, key.mode, degree, { ache });
		let best = near;
		let bestDistance = Infinity;
		for (const tone of tones) {
			for (const octave of [-12, 0, 12]) {
				const candidate = tone + octave;
				if (candidate < low || candidate > high) {
					continue;
				}
				const distance = Math.abs(candidate - near);
				if (distance < bestDistance) {
					bestDistance = distance;
					best = candidate;
				}
			}
		}
		return best;
	};
	const stepNarrow = (tonic: number, from: number, time: number): number => {
		const roll = rng();
		const steps =
			roll < 0.6
				? rng() < 0.5
					? 1
					: -1
				: roll < 0.9
					? rng() < 0.5
						? 2
						: -2
					: 0;
		let candidate = transposeDiatonic(tonic, key.mode, from, steps);
		if (candidate > high || candidate < low) {
			candidate = transposeDiatonic(tonic, key.mode, from, -steps);
		}
		if (Math.abs(candidate - from) > 5) {
			candidate = transposeDiatonic(tonic, key.mode, from, steps > 0 ? 1 : -1);
		}
		candidate = nearestScaleTone(tonic, key.mode, candidate, low, high);
		if (Math.abs(time % 4) < 0.01 && rng() < 0.7) {
			const snapped = chordToneNear(time, candidate, tonic);
			if (Math.abs(snapped - from) <= 4) {
				return snapped;
			}
		}
		return candidate;
	};
	// Stanza: syllabic and narrow with breath rests every couple bars.
	const verseStart = verse?.startBeat ?? 4;
	const verseLength = verse?.beats ?? 24;
	let cursor = verseStart;
	const verseEnd = verseStart + verseLength;
	let current = chordToneNear(
		verseStart,
		tonicInWindow(key.tonicPc, low, high),
	);
	while (cursor < verseEnd - 0.5) {
		const atBar = Math.abs(cursor % 4) < 0.01;
		if (atBar && cursor > verseStart) {
			const snapped = chordToneNear(cursor, current);
			current =
				Math.abs(snapped - current) <= 4
					? snapped
					: stepNarrow(tonicRef, current, cursor);
		} else if (cursor > verseStart) {
			current = stepNarrow(tonicRef, current, cursor);
		}
		current = nearestScaleTone(
			tonicRef,
			key.mode,
			Math.min(current, 80),
			low,
			80,
		);
		const remaining = verseEnd - cursor;
		const duration = Math.min(
			pickFrom(rng, [0.5, 1, 1, 1.5] as const),
			remaining,
		);
		if (duration <= 0) {
			break;
		}
		const phraseEnd =
			(cursor - verseStart) % 8 >= 6 || cursor + duration >= verseEnd - 0.01;
		const restAfter =
			phraseEnd && rng() < 0.6
				? Math.min(rng() < 0.5 ? 0.5 : 1, verseEnd - (cursor + duration))
				: 0;
		const velocity = clampVelocity(
			(duration >= 1.5 ? 0.58 : 0.55) * balance.lead,
		);
		events.push({
			duration,
			kind: "tone",
			midi: current,
			time: cursor,
			velocity,
			voice: "lead",
		});
		cursor += duration + restAfter;
	}
	const verseEndPitch = current;
	// Pre-chorus: stepwise climb into a high refrain entrance.
	const preStart = prechorus?.startBeat ?? verseEnd;
	const preLength = prechorus?.beats ?? 16;
	const chorusStart = chorus?.startBeat ?? preStart + preLength;
	const chorusEntrance = chordToneNear(
		chorusStart,
		Math.min(high, Math.max(78, verseEndPitch + 3)),
	);
	const preNotes = 8;
	let prePitch = verseEndPitch;
	let preCursor = preStart;
	for (let index = 0; index < preNotes; index += 1) {
		const remainingNotes = preNotes - index;
		const remainingSteps = diatonicStepsBetween(
			tonicRef,
			key.mode,
			prePitch,
			chorusEntrance,
		);
		const step = Math.max(
			-1,
			Math.min(2, Math.round(remainingSteps / remainingNotes)),
		);
		if (index > 0) {
			prePitch = nearestScaleTone(
				tonicRef,
				key.mode,
				transposeDiatonic(tonicRef, key.mode, prePitch, step),
				low,
				high,
			);
		}
		const duration =
			index === preNotes - 1 ? preStart + preLength - preCursor : 1.5;
		const velocity = clampVelocity((0.56 + index * 0.008) * balance.lead);
		events.push({
			duration: Math.min(duration, preStart + preLength - preCursor),
			kind: "tone",
			midi: prePitch,
			time: preCursor,
			velocity,
			voice: "lead",
		});
		preCursor += duration + 0.5;
		if (preCursor >= preStart + preLength - 0.5) {
			break;
		}
	}
	// Refrain hook: one short original rhythm per piece, sung twice per 8 bars
	// with long holds and chord-tones on barlines at higher tessitura.
	const hookRhythm = makeHookRhythm(rng);
	const singHook = (
		start: number,
		length: number,
		from: number,
		tonic: number,
		shortVel: number,
		longVel: number,
	): number => {
		let hookCursor = start;
		let hookPitch = from;
		const end = start + length;
		const patternLength = 16;
		let patternIndex = 0;
		let noteIndex = 0;
		while (hookCursor < end - 0.25) {
			const slotTime = start + ((hookCursor - start) % patternLength);
			const pattern = hookRhythm[patternIndex % hookRhythm.length] as {
				duration: number;
				restAfter: number;
			};
			const remaining = end - hookCursor;
			const duration = Math.min(pattern.duration, remaining);
			if (duration <= 0) {
				break;
			}
			if (noteIndex > 0) {
				if (Math.abs(slotTime % 4) < 0.01) {
					const snapped = chordToneNear(slotTime, hookPitch, tonic);
					hookPitch =
						Math.abs(snapped - hookPitch) <= 4
							? snapped
							: stepNarrow(tonic, hookPitch, slotTime);
				} else {
					hookPitch = stepNarrow(tonic, hookPitch, slotTime);
				}
				hookPitch = nearestScaleTone(
					tonic,
					key.mode,
					Math.max(hookPitch, 78),
					78,
					high,
				);
			} else {
				hookPitch = nearestScaleTone(
					tonic,
					key.mode,
					Math.max(hookPitch, 78),
					78,
					high,
				);
			}
			const velocity = clampVelocity(
				(duration >= 1.5 ? longVel : shortVel) * balance.lead,
			);
			events.push({
				duration,
				kind: "tone",
				midi: hookPitch,
				time: hookCursor,
				velocity,
				voice: "lead",
			});
			hookCursor +=
				duration + Math.min(pattern.restAfter, end - (hookCursor + duration));
			patternIndex += 1;
			noteIndex += 1;
		}
		return hookPitch;
	};
	// Ensure refrain sits clearly above the stanza: lift the entrance until
	// its tessitura clears the stanza mean by a full step.
	let chorusEndPitch = chorusEntrance;
	if (chorus !== undefined) {
		chorusEndPitch = singHook(
			chorus.startBeat,
			chorus.beats,
			chorusEntrance,
			tonicRef,
			0.62,
			0.68,
		);
	}
	// Bridge: one-bar violin gap, then a soft answering line.
	if (bridge !== undefined) {
		const gapEnd = bridge.startBeat + 4;
		const lineEnd = bridge.startBeat + bridge.beats;
		let bridgeCursor = gapEnd;
		let bridgePitch = nearestScaleTone(
			tonicRef,
			key.mode,
			chorusEndPitch - 2,
			low,
			high,
		);
		bridgePitch = chordToneNear(gapEnd, bridgePitch);
		while (bridgeCursor < lineEnd - 0.5) {
			if (bridgeCursor > gapEnd) {
				bridgePitch = stepNarrow(tonicRef, bridgePitch, bridgeCursor);
			}
			const remaining = lineEnd - bridgeCursor;
			const duration = Math.min(
				pickFrom(rng, [0.5, 1, 1.5] as const),
				remaining,
			);
			if (duration <= 0) {
				break;
			}
			const restAfter = Math.min(0.5, lineEnd - (bridgeCursor + duration));
			events.push({
				duration,
				kind: "tone",
				midi: bridgePitch,
				time: bridgeCursor,
				velocity: clampVelocity((duration >= 1.5 ? 0.6 : 0.56) * balance.lead),
				voice: "lead",
			});
			bridgeCursor += duration + restAfter;
		}
		chorusEndPitch = bridgePitch;
	}
	// Lifted final refrain: same hook rhythm a whole step up, tucked louder.
	if (final !== undefined) {
		const liftedEntrance = nearestScaleTone(
			liftedRef,
			key.mode,
			chorusEntrance + 2,
			low,
			high,
		);
		const liftedStart = chordToneNear(
			final.startBeat,
			liftedEntrance,
			liftedRef,
		);
		singHook(final.startBeat, final.beats, liftedStart, liftedRef, 0.66, 0.72);
	}
	const finalTonic = tonicInWindow(liftedPc, low, high);
	const dominantTone = voiceLeadingTone(
		liftedRef,
		key,
		slots,
		outro.startBeat,
		chorusEndPitch,
		finalTonic,
		low,
		high,
	);
	if (outro.beats >= 8) {
		events.push({
			duration: 3.5,
			kind: "tone",
			midi: dominantTone,
			time: outro.startBeat,
			velocity: clampVelocity(0.6 * balance.lead),
			voice: "lead",
		});
	} else if (outro.beats >= 4) {
		events.push({
			duration: 1.7,
			kind: "tone",
			midi: dominantTone,
			time: outro.startBeat,
			velocity: clampVelocity(0.6 * balance.lead),
			voice: "lead",
		});
	}
	events.push({
		duration: Math.min(
			3.5,
			Math.max(1.5, beats - (outro.startBeat + outro.beats - 2)),
		),
		kind: "tone",
		midi: finalTonic,
		time: outro.startBeat + outro.beats - 2,
		velocity: clampVelocity(0.64 * balance.lead),
		voice: "lead",
	});
}

function makeHookRhythm(
	rng: RandomSource,
): { duration: number; restAfter: number }[] {
	const pattern: { duration: number; restAfter: number }[] = [];
	let cursor = 0;
	const total = 16;
	let hasLong = false;
	while (cursor < total - 0.25) {
		const remaining = total - cursor;
		let duration: number;
		if (!hasLong && cursor >= 8 && remaining >= 2) {
			duration = pickFrom(rng, [2, 2.5, 3] as const);
			duration = Math.min(duration, remaining);
		} else {
			duration = pickFrom(rng, [0.5, 1, 1, 1.5, 2] as const);
			duration = Math.min(duration, remaining);
		}
		if (duration >= 2) {
			hasLong = true;
		}
		const restAfter = Math.min(
			pickFrom(rng, [0, 0, 0.5] as const),
			remaining - duration,
		);
		pattern.push({ duration, restAfter });
		cursor += duration + restAfter;
		if (pattern.length > 24) {
			break;
		}
	}
	if (!hasLong && pattern.length > 0) {
		const middle = pattern[Math.floor(pattern.length / 2)] as {
			duration: number;
			restAfter: number;
		};
		middle.duration = Math.min(2.5, middle.duration + 0.5);
	}
	return pattern;
}

// Pick the outro dominant chord tone with the smoothest voice leading:
// minimize the larger of the two surrounding jumps, then the total motion.
function voiceLeadingTone(
	tonicRef: number,
	key: PopKey,
	slots: ChordSlot[],
	time: number,
	previous: number,
	tonic: number,
	low: number,
	high: number,
): number {
	const slot = slots.find(
		(candidate) =>
			time >= candidate.start && time < candidate.start + candidate.length,
	);
	const degree = slot?.degree ?? 5;
	const tones = spellChord(tonicRef, key.mode, degree);
	let best = tonic;
	let bestCost: readonly [number, number] = [Infinity, Infinity];
	for (const tone of tones) {
		for (const octave of [-12, 0, 12]) {
			const candidate = tone + octave;
			if (candidate < low || candidate > high) {
				continue;
			}
			const cost: readonly [number, number] = [
				Math.max(Math.abs(candidate - previous), Math.abs(candidate - tonic)),
				Math.abs(candidate - previous) + Math.abs(candidate - tonic),
			];
			if (
				cost[0] < bestCost[0] ||
				(cost[0] === bestCost[0] && cost[1] < bestCost[1])
			) {
				bestCost = cost;
				best = candidate;
			}
		}
	}
	return best;
}

function pushCounter(
	rng: RandomSource,
	key: PopKey,
	slots: ChordSlot[],
	sections: PopSection[],
	events: MusicEvent[],
	balance: PopBalance,
): void {
	const tonicRef = 60 + (key.tonicPc % 12);
	const liftedRef = tonicRef + 2;
	const low = 69;
	const high = 80;
	const bridge = sections.find((section) => section.name === "bridge");
	const final = sections.find((section) => section.name === "final");
	if (bridge === undefined || final === undefined) {
		return;
	}
	const character = Math.floor(rng() * 3);
	const slotAt = (time: number): ChordSlot | undefined => {
		for (const slot of slots) {
			if (time >= slot.start && time < slot.start + slot.length) {
				return slot;
			}
		}
		return undefined;
	};
	const chordToneNear = (time: number, near: number): number => {
		const slot = slotAt(time);
		const tonic = slot?.lift === true ? liftedRef : tonicRef;
		const degree = slot?.degree ?? 1;
		const ache = slot?.ache === true;
		const tones = spellVintageChord(tonic, key.mode, degree, { ache });
		let best = near;
		let bestDistance = Infinity;
		for (const tone of tones) {
			for (const octave of [-12, 0, 12]) {
				const candidate = tone + octave;
				if (candidate < low || candidate > high) {
					continue;
				}
				const distance = Math.abs(candidate - near);
				if (distance < bestDistance) {
					bestDistance = distance;
					best = candidate;
				}
			}
		}
		return best;
	};
	const stepTrumpet = (
		from: number,
		time: number,
		preferDown = false,
	): number => {
		const roll = rng();
		const steps =
			roll < 0.5
				? preferDown
					? -1
					: 1
				: roll < 0.8
					? preferDown
						? -2
						: 2
					: 0;
		let candidate = transposeDiatonic(tonicRef, key.mode, from, steps);
		if (candidate > high || candidate < low) {
			candidate = transposeDiatonic(tonicRef, key.mode, from, -steps);
		}
		if (Math.abs(candidate - from) > 5) {
			candidate = transposeDiatonic(
				tonicRef,
				key.mode,
				from,
				steps > 0 ? 1 : -1,
			);
		}
		candidate = nearestScaleTone(tonicRef, key.mode, candidate, low, high);
		if (Math.abs(time % 4) < 0.01) {
			const snapped = chordToneNear(time, candidate);
			if (Math.abs(snapped - from) <= 4) {
				return snapped;
			}
		}
		return candidate;
	};
	// Bridge: violin gap plus counter answer in the first bar.
	const gapStart = bridge.startBeat;
	if (character === 0) {
		let cursor = gapStart;
		let pitch = chordToneNear(gapStart, 74);
		for (const [duration, rest] of [
			[0.5, 0.5],
			[0.5, 0.5],
			[1, 0.5],
		] as const) {
			events.push({
				duration,
				kind: "tone",
				midi: pitch,
				time: cursor,
				velocity: clampVelocity(0.5 * balance.lead),
				voice: "trumpet",
			});
			cursor += duration + rest;
			pitch = stepTrumpet(pitch, cursor);
		}
	} else if (character === 1) {
		let pitch = chordToneNear(gapStart, 73);
		for (let offset = 0; offset < 4; offset += 1) {
			if (offset > 0) {
				pitch = stepTrumpet(pitch, gapStart + offset);
			}
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: pitch,
				time: gapStart + offset,
				velocity: clampVelocity(0.48 * balance.lead),
				voice: "trumpet",
			});
		}
	} else {
		events.push({
			duration: 3.5,
			kind: "tone",
			midi: chordToneNear(gapStart, 72),
			time: gapStart,
			velocity: clampVelocity(0.52 * balance.lead),
			voice: "trumpet",
		});
	}
	// Final refrain: layer under/against the violin hook with offset entries,
	// contrary or oblique motion, and a lower register.
	const leadFinal = events
		.filter(
			(event) =>
				event.kind === "tone" &&
				event.voice === "lead" &&
				event.time >= final.startBeat &&
				event.time < final.startBeat + final.beats,
		)
		.sort((a, b) => a.time - b.time);
	const leadPitchAt = (time: number): number | null => {
		for (let index = leadFinal.length - 1; index >= 0; index -= 1) {
			const note = leadFinal[index];
			if (note?.kind !== "tone") {
				continue;
			}
			if (note.time <= time && time < note.time + note.duration) {
				return note.midi;
			}
			if (note.time <= time) {
				return note.midi;
			}
		}
		return null;
	};
	if (character === 0) {
		for (const note of leadFinal) {
			if (note.kind !== "tone" || note.duration < 1.5) {
				continue;
			}
			let pitch = chordToneNear(note.time + 0.25, 72);
			for (const offset of [0.25, 1.0]) {
				const time = note.time + offset;
				if (time + 0.5 > note.time + note.duration) {
					break;
				}
				if (offset > 0.25) {
					pitch = stepTrumpet(pitch, time);
				}
				const leadPitch = leadPitchAt(time);
				if (leadPitch !== null && pitch >= leadPitch - 2) {
					pitch = nearestScaleTone(
						tonicRef,
						key.mode,
						Math.min(pitch, leadPitch - 3),
						low,
						high,
					);
				}
				events.push({
					duration: 0.5,
					kind: "tone",
					midi: pitch,
					time,
					velocity: clampVelocity(0.44 * balance.lead),
					voice: "trumpet",
				});
			}
		}
	} else if (character === 1) {
		let pitch = chordToneNear(final.startBeat + 0.5, 73);
		let previousLead: number | null = null;
		for (
			let time = final.startBeat + 0.5;
			time < final.startBeat + final.beats - 0.5;
			time += 1
		) {
			const leadPitch = leadPitchAt(time);
			let preferDown = false;
			if (leadPitch !== null && previousLead !== null) {
				preferDown = leadPitch > previousLead;
			}
			if (time > final.startBeat + 0.5) {
				pitch = stepTrumpet(pitch, time, preferDown);
			}
			const currentLead = leadPitch ?? pitch + 5;
			if (pitch >= currentLead - 2) {
				pitch = nearestScaleTone(
					tonicRef,
					key.mode,
					Math.min(pitch, currentLead - 3),
					low,
					high,
				);
			}
			events.push({
				duration: 0.9,
				kind: "tone",
				midi: pitch,
				time,
				velocity: clampVelocity(0.44 * balance.lead),
				voice: "trumpet",
			});
			previousLead = leadPitch;
		}
	} else {
		let pitch = chordToneNear(final.startBeat + 1, 72);
		for (
			let time = final.startBeat + 1;
			time < final.startBeat + final.beats - 1;
			time += 4
		) {
			if (time > final.startBeat + 1) {
				pitch = stepTrumpet(pitch, time);
			}
			const leadPitch = leadPitchAt(time) ?? pitch + 5;
			if (pitch >= leadPitch - 2) {
				pitch = nearestScaleTone(
					tonicRef,
					key.mode,
					Math.min(pitch, leadPitch - 3),
					low,
					high,
				);
			}
			events.push({
				duration: 3,
				kind: "tone",
				midi: pitch,
				time,
				velocity: clampVelocity(0.48 * balance.lead),
				voice: "trumpet",
			});
		}
	}
}

function pushGroove(
	sections: PopSection[],
	events: MusicEvent[],
	balance: PopBalance,
): void {
	const refrains = sections.filter(
		(section) => section.name === "chorus" || section.name === "final",
	);
	const dropStarts = new Set(refrains.map((section) => section.startBeat - 1));
	const isDropBeat = (time: number): boolean => {
		for (const start of dropStarts) {
			if (time >= start && time < start + 1) {
				return true;
			}
		}
		return false;
	};
	for (const section of sections) {
		const gain = sectionGain(section.name);
		for (let bar = 0; bar < section.bars; bar += 1) {
			const barStart = section.startBeat + bar * 4;
			const isLastBar = bar === section.bars - 1;
			const leadsIntoRefrain =
				(section.name === "prechorus" || section.name === "bridge") &&
				isLastBar;
			if (section.name === "intro") {
				for (const offset of [0.5, 2.5]) {
					events.push({
						kind: "hat",
						time: barStart + offset,
						velocity: clampVelocity(0.3 * balance.hat * gain),
					});
				}
				continue;
			}
			if (section.name === "verse") {
				events.push({
					kind: "kick",
					time: barStart,
					velocity: clampVelocity(0.45 * balance.kick * gain),
				});
				for (const offset of [0.5, 1.5, 2.5, 3.5]) {
					events.push({
						kind: "hat",
						time: barStart + offset,
						velocity: clampVelocity(0.32 * balance.hat * gain),
					});
				}
				continue;
			}
			if (section.name === "prechorus") {
				if (bar === 0) {
					events.push({
						kind: "kick",
						time: barStart,
						velocity: clampVelocity(0.55 * balance.kick * gain),
					});
					events.push({
						kind: "clap",
						time: barStart + 2,
						velocity: clampVelocity(0.45 * balance.clap * gain),
					});
					for (const offset of [0.5, 1.5, 2.5, 3.5]) {
						events.push({
							kind: "hat",
							time: barStart + offset,
							velocity: clampVelocity(0.36 * balance.hat * gain),
						});
					}
					continue;
				}
				if (bar === 1) {
					for (const offset of [0, 2]) {
						events.push({
							kind: "kick",
							time: barStart + offset,
							velocity: clampVelocity(0.6 * balance.kick * gain),
						});
					}
					for (const offset of [1, 3]) {
						events.push({
							kind: "clap",
							time: barStart + offset,
							velocity: clampVelocity(0.48 * balance.clap * gain),
						});
					}
					for (const offset of [0.5, 1.5, 2.5, 3.5]) {
						events.push({
							kind: "hat",
							time: barStart + offset,
							velocity: clampVelocity(0.4 * balance.hat * gain),
						});
					}
					continue;
				}
				if (bar === 2) {
					for (const offset of [0, 1, 2, 3]) {
						events.push({
							kind: "kick",
							time: barStart + offset,
							velocity: clampVelocity(0.64 * balance.kick * gain),
						});
					}
					for (const offset of [1, 3]) {
						events.push({
							kind: "clap",
							time: barStart + offset,
							velocity: clampVelocity(0.5 * balance.clap * gain),
						});
					}
					for (const offset of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
						if (isDropBeat(barStart + offset)) {
							continue;
						}
						events.push({
							kind: "hat",
							time: barStart + offset,
							velocity: clampVelocity(0.44 * balance.hat * gain),
						});
					}
					continue;
				}
				for (const offset of [0, 0.5, 1, 1.5, 2, 2.5]) {
					events.push({
						kind: "kick",
						time: barStart + offset,
						velocity: clampVelocity(0.66 * balance.kick * gain),
					});
				}
				for (const offset of [1]) {
					events.push({
						kind: "clap",
						time: barStart + offset,
						velocity: clampVelocity(0.52 * balance.clap * gain),
					});
				}
				for (const offset of [0.5, 1, 1.5, 2, 2.5]) {
					events.push({
						kind: "hat",
						time: barStart + offset,
						velocity: clampVelocity(0.46 * balance.hat * gain),
					});
				}
				events.push({
					kind: "kick",
					time: barStart + 3.5,
					velocity: clampVelocity(0.7 * balance.kick * gain),
				});
				continue;
			}
			if (section.name === "chorus" || section.name === "final") {
				const loud = section.name === "final" ? 1.08 : 1.0;
				for (const offset of [0, 2]) {
					events.push({
						kind: "kick",
						time: barStart + offset,
						velocity: clampVelocity(
							(section.name === "final" ? 0.75 : 0.68) *
								balance.kick *
								gain *
								loud,
						),
					});
				}
				for (const offset of [1, 3]) {
					events.push({
						kind: "clap",
						time: barStart + offset,
						velocity: clampVelocity(
							(section.name === "final" ? 0.57 : 0.52) * balance.clap * gain,
						),
					});
				}
				for (const offset of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
					events.push({
						kind: "hat",
						time: barStart + offset,
						velocity: clampVelocity(
							(section.name === "final" ? 0.51 : 0.46) * balance.hat * gain,
						),
					});
				}
				continue;
			}
			if (section.name === "bridge") {
				if (!leadsIntoRefrain) {
					for (const offset of [0.5, 2.5]) {
						events.push({
							kind: "hat",
							time: barStart + offset,
							velocity: clampVelocity(0.3 * balance.hat * gain),
						});
					}
					continue;
				}
				events.push({
					kind: "kick",
					time: barStart,
					velocity: clampVelocity(0.55 * balance.kick * gain),
				});
				events.push({
					kind: "kick",
					time: barStart + 2,
					velocity: clampVelocity(0.6 * balance.kick * gain),
				});
				for (const offset of [0.5, 1.5, 2.5]) {
					events.push({
						kind: "hat",
						time: barStart + offset,
						velocity: clampVelocity(0.36 * balance.hat * gain),
					});
				}
				events.push({
					kind: "kick",
					time: barStart + 3.5,
					velocity: clampVelocity(0.68 * balance.kick * gain),
				});
				continue;
			}
			events.push({
				kind: "kick",
				time: barStart,
				velocity: clampVelocity(0.62 * balance.kick * gain),
			});
		}
	}
}
