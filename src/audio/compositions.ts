import type { GenreId } from "./genres";

// "lead" is the upper line (melody or chordal stabs) and "pad" the sustained
// comp; "bass" is the low line; "trumpet" is the independent jazz lead.
export type Voice = "bass" | "lead" | "pad" | "trumpet";

export type MusicEvent =
	| {
			duration: number;
			kind: "tone";
			midi: number;
			time: number;
			velocity: number;
			voice: Voice;
	  }
	| { kind: "clap" | "hat" | "kick"; time: number; velocity: number };

// Events are listed in any order, but Tone's monophonic voices assert
// non-decreasing start times, so the engine dispatches through this sort.
export function orderEventsByTime(events: readonly MusicEvent[]): MusicEvent[] {
	return [...events].sort((a, b) => a.time - b.time);
}

export interface Composition {
	beats: number;
	events: MusicEvent[];
}

// compositionForGenre is the seam where future long-form generative
// composers plug in: today it returns one frozen piece per genre.
export function compositionForGenre(id: GenreId): Composition {
	switch (id) {
		case "sonatina":
			return sonatinaComposition();
		case "nocturne":
			return nocturneComposition();
		case "jazz":
			return jazzComposition();
		case "ambient":
			return ambientComposition();
		case "techno":
			return technoComposition();
		case "pop":
			return popComposition();
		default: {
			const exhaustive: never = id;
			throw new Error(`Unknown genre: ${String(exhaustive)}`);
		}
	}
}

function sonatinaComposition(): Composition {
	const events: MusicEvent[] = [];
	const progression = [
		{ root: 36, third: 4 },
		{ root: 33, third: 3 },
		{ root: 29, third: 4 },
		{ root: 31, third: 4 },
		{ root: 36, third: 4 },
		{ root: 29, third: 4 },
		{ root: 31, third: 4 },
		{ root: 36, third: 4 },
	];
	for (const [bar, chord] of progression.entries()) {
		const line = [
			chord.root,
			chord.root + 7,
			chord.root + chord.third,
			chord.root + 7,
			chord.root,
			chord.root + 7,
			chord.root + chord.third,
			chord.root + 7,
		];
		for (const [step, midi] of line.entries()) {
			events.push({
				duration: 0.4,
				kind: "tone",
				midi,
				time: bar * 4 + step * 0.5,
				velocity: step === 0 ? 0.58 : 0.48,
				voice: "bass",
			});
		}
	}
	const lead: { duration: number; midi: number; time: number }[] = [
		{ duration: 1.8, midi: 72, time: 0 },
		{ duration: 1.8, midi: 74, time: 4 },
		{ duration: 1.8, midi: 76, time: 8 },
		{ duration: 1.8, midi: 79, time: 12 },
		{ duration: 1.8, midi: 81, time: 16 },
		{ duration: 1.8, midi: 79, time: 20 },
		{ duration: 1.8, midi: 76, time: 24 },
		{ duration: 3.5, midi: 72, time: 28 },
	];
	for (const note of lead) {
		events.push({
			duration: note.duration,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: note.time === 28 ? 0.62 : 0.58,
			voice: "lead",
		});
	}
	return { beats: 32, events };
}

function nocturneComposition(): Composition {
	const events: MusicEvent[] = [];
	const progression = [
		{ root: 36, third: 4 },
		{ root: 33, third: 3 },
		{ root: 29, third: 4 },
		{ root: 31, third: 4 },
	];
	for (const [bar, chord] of progression.entries()) {
		const arpeggio = [
			chord.root,
			chord.root + 7,
			chord.root + chord.third + 12,
		];
		for (let beat = 0; beat < 4; beat += 1) {
			for (const [sub, midi] of arpeggio.entries()) {
				events.push({
					duration: 1.5,
					kind: "tone",
					midi,
					time: bar * 4 + beat + sub / 3,
					velocity: sub === 0 ? 0.38 : 0.32,
					voice: "bass",
				});
			}
		}
	}
	const lead: {
		duration: number;
		midi: number;
		time: number;
		velocity: number;
	}[] = [
		{ duration: 0.95, midi: 72, time: 0, velocity: 0.55 },
		{ duration: 0.95, midi: 74, time: 1, velocity: 0.6 },
		{ duration: 0.95, midi: 76, time: 2, velocity: 0.6 },
		{ duration: 1.9, midi: 77, time: 4, velocity: 0.62 },
		{ duration: 0.95, midi: 79, time: 6, velocity: 0.65 },
		{ duration: 1.9, midi: 81, time: 8, velocity: 0.62 },
		{ duration: 0.95, midi: 74, time: 10, velocity: 0.58 },
		{ duration: 3, midi: 72, time: 12, velocity: 0.55 },
	];
	for (const note of lead) {
		events.push({
			duration: note.duration,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: note.velocity,
			voice: "lead",
		});
	}
	return { beats: 16, events };
}

function jazzComposition(): Composition {
	const events: MusicEvent[] = [];
	const bassLine: { midi: number; time: number }[] = [
		{ midi: 36, time: 0 },
		{ midi: 40, time: 1 },
		{ midi: 43, time: 2 },
		{ midi: 32, time: 3 },
		{ midi: 33, time: 4 },
		{ midi: 36, time: 5 },
		{ midi: 40, time: 6 },
		{ midi: 37, time: 7 },
		{ midi: 38, time: 8 },
		{ midi: 41, time: 9 },
		{ midi: 43, time: 10 },
		{ midi: 32, time: 11 },
		{ midi: 31, time: 12 },
		{ midi: 34, time: 13 },
		{ midi: 38, time: 14 },
		{ midi: 35, time: 15 },
	];
	for (const note of bassLine) {
		events.push({
			duration: 0.9,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: 0.6,
			voice: "bass",
		});
	}
	const comp: { time: number; voicing: readonly number[] }[] = [
		{ time: 0, voicing: [64, 67, 71] },
		{ time: 1.6, voicing: [64, 67, 71] },
		{ time: 2.6, voicing: [64, 67, 71] },
		{ time: 4, voicing: [60, 64, 67] },
		{ time: 5.6, voicing: [60, 64, 67] },
		{ time: 6.6, voicing: [60, 64, 67] },
		{ time: 12, voicing: [62, 65, 69] },
		{ time: 13.6, voicing: [62, 65, 69] },
		{ time: 14.6, voicing: [62, 65, 69] },
	];
	for (const stab of comp) {
		for (const midi of stab.voicing) {
			events.push({
				duration: 0.7,
				kind: "tone",
				midi,
				time: stab.time,
				velocity: 0.52,
				voice: "lead",
			});
		}
	}
	const trumpet: { duration: number; midi: number; time: number }[] = [
		{ duration: 1.5, midi: 78, time: 0 },
		{ duration: 0.5, midi: 79, time: 2.6 },
		{ duration: 1, midi: 81, time: 8.6 },
		{ duration: 0.5, midi: 79, time: 10.6 },
		{ duration: 1, midi: 76, time: 12 },
		{ duration: 1.5, midi: 78, time: 14.6 },
	];
	for (const note of trumpet) {
		events.push({
			duration: note.duration,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: 0.58,
			voice: "trumpet",
		});
	}
	return { beats: 16, events };
}

function ambientComposition(): Composition {
	const events: MusicEvent[] = [];
	events.push({
		duration: 16,
		kind: "tone",
		midi: 36,
		time: 0,
		velocity: 0.2,
		voice: "pad",
	});
	const bars: { time: number; chord: readonly number[]; velocity: number }[] = [
		{ chord: [72, 76, 79, 83], time: 0, velocity: 0.3 },
		{ chord: [72, 76, 79, 83], time: 4, velocity: 0.32 },
		{ chord: [69, 72, 76, 79], time: 8, velocity: 0.34 },
		{ chord: [67, 71, 74, 79], time: 12, velocity: 0.36 },
	];
	for (const bar of bars) {
		for (const midi of bar.chord) {
			events.push({
				duration: 6,
				kind: "tone",
				midi,
				time: bar.time,
				velocity: bar.velocity,
				voice: "pad",
			});
		}
	}
	const pings: {
		duration: number;
		midi: number;
		time: number;
		velocity: number;
	}[] = [
		{ duration: 2, midi: 88, time: 2, velocity: 0.25 },
		{ duration: 3, midi: 91, time: 10, velocity: 0.3 },
	];
	for (const ping of pings) {
		events.push({
			duration: ping.duration,
			kind: "tone",
			midi: ping.midi,
			time: ping.time,
			velocity: ping.velocity,
			voice: "lead",
		});
	}
	return { beats: 16, events };
}

function technoComposition(): Composition {
	const events: MusicEvent[] = [];
	for (let beat = 0; beat < 16; beat += 1) {
		events.push({
			kind: "kick",
			time: beat,
			velocity: beat % 4 === 0 ? 1 : 0.9,
		});
	}
	for (let beat = 0; beat < 16; beat += 1) {
		events.push({
			kind: "hat",
			time: beat + 0.5,
			velocity: beat % 2 === 1 ? 0.75 : 0.6,
		});
	}
	for (const time of [1, 3, 5, 7, 9, 11, 13, 15]) {
		events.push({ kind: "clap", time, velocity: 0.8 });
	}
	const bassRoots = [33, 29, 36, 31];
	for (const [bar, root] of bassRoots.entries()) {
		for (let step = 0; step < 16; step += 1) {
			events.push({
				duration: 0.22,
				kind: "tone",
				midi: root + (step % 8 === 7 ? 12 : 0),
				time: bar * 4 + step * 0.25,
				velocity: step % 4 === 0 ? 0.7 : 0.45,
				voice: "bass",
			});
		}
	}
	const stabs: { chord: readonly number[]; time: number }[] = [
		{ chord: [81, 84, 88], time: 1.5 },
		{ chord: [72, 76, 79], time: 9.5 },
	];
	for (const stab of stabs) {
		for (const midi of stab.chord) {
			events.push({
				duration: 0.18,
				kind: "tone",
				midi,
				time: stab.time,
				velocity: 0.5,
				voice: "lead",
			});
		}
	}
	return { beats: 16, events };
}

function popComposition(): Composition {
	const events: MusicEvent[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		events.push({
			kind: "kick",
			time: bar * 4,
			velocity: 0.7,
		});
		events.push({
			kind: "kick",
			time: bar * 4 + 2,
			velocity: 0.6,
		});
		events.push({ kind: "clap", time: bar * 4 + 1, velocity: 0.5 });
		events.push({ kind: "clap", time: bar * 4 + 3, velocity: 0.5 });
	}
	for (let beat = 0; beat < 16; beat += 1) {
		events.push({
			kind: "hat",
			time: beat + 0.5,
			velocity: beat % 2 === 1 ? 0.45 : 0.35,
		});
	}
	const bassRoots = [48, 45, 41, 43];
	for (const [bar, root] of bassRoots.entries()) {
		const line = [
			root,
			root + 7,
			root + 12,
			root + 7,
			root,
			root + 7,
			root + 12,
			root + 7,
		];
		for (const [step, midi] of line.entries()) {
			events.push({
				duration: 0.35,
				kind: "tone",
				midi,
				time: bar * 4 + step * 0.5,
				velocity: step === 0 ? 0.62 : 0.48,
				voice: "bass",
			});
		}
	}
	const voicings: readonly (readonly number[])[] = [
		[60, 64, 67],
		[60, 64, 67],
		[60, 65, 69],
		[60, 64, 67],
	];
	for (const [bar, voicing] of voicings.entries()) {
		for (const offset of [0.5, 2.5]) {
			const time = bar * 4 + offset;
			for (const midi of voicing) {
				events.push({
					duration: 0.35,
					kind: "tone",
					midi,
					time,
					velocity: 0.43,
					voice: "pad",
				});
			}
		}
	}
	const lead: {
		duration: number;
		midi: number;
		time: number;
		velocity: number;
	}[] = [
		{ duration: 1.7, midi: 72, time: 0, velocity: 0.58 },
		{ duration: 1.7, midi: 74, time: 4, velocity: 0.58 },
		{ duration: 1.7, midi: 76, time: 8, velocity: 0.58 },
		{ duration: 3.5, midi: 72, time: 12, velocity: 0.62 },
	];
	for (const note of lead) {
		events.push({
			duration: note.duration,
			kind: "tone",
			midi: note.midi,
			time: note.time,
			velocity: note.velocity,
			voice: "lead",
		});
	}
	return { beats: 16, events };
}
