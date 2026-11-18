import { describe, expect, test } from "vitest";
import type { GenreId } from "./genres";
import {
	ambientPattern,
	JAZZ_CHORD_INTERVALS,
	JAZZ_ROOT_PCS,
	JAZZ_SWING,
	type JazzFunction,
	jazzPattern,
	LOOP_BEATS,
	type MusicEvent,
	mulberry32,
	nocturnePattern,
	orderEventsByTime,
	PENTATONIC,
	type PianoFunction,
	POLYPHONIC_VOICES,
	patternForGenre,
	pickJazzProgression,
	pickPianoProgression,
	popPattern,
	SCALE,
	SEVENTH_TONES,
	sonatinaPattern,
	stepPianoMelody,
	technoPattern,
	type Voice,
} from "./patterns";

type Tone = Extract<MusicEvent, { kind: "tone" }>;

const patternIds: GenreId[] = [
	"sonatina",
	"nocturne",
	"jazz",
	"ambient",
	"techno",
	"pop",
];

function tones(id: GenreId, seed: number): Tone[] {
	return patternForGenre(id)(mulberry32(seed)).filter(
		(event): event is Tone => event.kind === "tone",
	);
}

function byTime(events: Tone[]): Tone[] {
	return [...events].sort((a, b) => a.time - b.time);
}

function leadLine(id: GenreId, seed: number): Tone[] {
	return byTime(tones(id, seed).filter((tone) => tone.voice === "lead"));
}

function bassLine(id: GenreId, seed: number): Tone[] {
	return byTime(tones(id, seed).filter((tone) => tone.voice === "bass"));
}

function padLine(id: GenreId, seed: number): Tone[] {
	return byTime(tones(id, seed).filter((tone) => tone.voice === "pad"));
}

function expectInLoop(id: GenreId, tone: Tone): void {
	expect(tone.time).toBeGreaterThanOrEqual(0);
	expect(tone.time).toBeLessThan(LOOP_BEATS[id]);
	expect(tone.duration).toBeGreaterThan(0);
	expect(tone.velocity).toBeGreaterThan(0);
	expect(tone.velocity).toBeLessThanOrEqual(1);
}

function meanVelocity(tones: Tone[]): number {
	return tones.reduce((sum, tone) => sum + tone.velocity, 0) / tones.length;
}

function pitchClass(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function jazzInterval(func: JazzFunction, index: number): number {
	const interval = JAZZ_CHORD_INTERVALS[func][index];
	if (interval === undefined) {
		throw new Error(`Missing jazz interval ${index} for ${func}`);
	}
	return interval;
}

// Strong-beat anchor tones: root, third, seventh, ninth (V7 also allows b9).
function jazzLeadPitchClasses(func: JazzFunction): Set<number> {
	const root = JAZZ_ROOT_PCS[func];
	const pcs = [
		0,
		jazzInterval(func, 1),
		jazzInterval(func, 3),
		jazzInterval(func, 4),
	].map((interval) => pitchClass(root + interval));
	if (func === "V") {
		pcs.push(pitchClass(root + 13));
	}
	return new Set(pcs);
}

// Rootless comp shells: third, seventh, plus a fifth or ninth color.
function jazzCompPitchClasses(func: JazzFunction): Set<number> {
	const root = JAZZ_ROOT_PCS[func];
	const pcs = [
		jazzInterval(func, 1),
		jazzInterval(func, 3),
		7,
		jazzInterval(func, 4),
	].map((interval) => pitchClass(root + interval));
	if (func === "V") {
		pcs.push(pitchClass(root + 13));
	}
	return new Set(pcs);
}

function trumpetLine(seed: number): Tone[] {
	return byTime(tones("jazz", seed).filter((tone) => tone.voice === "trumpet"));
}

function jazzDownbeats(seed: number): Tone[] {
	return bassLine("jazz", seed).filter(
		(tone) => Math.abs(tone.time % 4) < 1e-9,
	);
}

function compStabs(seed: number): { midi: number[]; time: number }[] {
	const byTime = new Map<number, number[]>();
	for (const tone of leadLine("jazz", seed)) {
		const group = byTime.get(tone.time) ?? [];
		group.push(tone.midi);
		byTime.set(tone.time, group);
	}
	return [...byTime.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([time, midi]) => ({ midi: [...midi].sort((a, b) => a - b), time }));
}

function emptyJazzBars(times: number[]): number[] {
	const empty: number[] = [];
	for (let bar = 0; bar < 4; bar += 1) {
		if (!times.some((time) => time >= bar * 4 && time < bar * 4 + 4)) {
			empty.push(bar);
		}
	}
	return empty;
}

function expectJazzRestOutsideZero(times: number[]): number {
	const empty = emptyJazzBars(times);
	expect(empty).toHaveLength(1);
	const rest = empty[0];
	if (rest === undefined) {
		throw new Error("Missing jazz rest bar");
	}
	expect(rest).toBeGreaterThanOrEqual(1);
	expect(rest).toBeLessThanOrEqual(3);
	return rest;
}

// Triad chord tones sounding on strong beats.
function sonatinaPitchClasses(func: PianoFunction): Set<number> {
	const triad = SEVENTH_TONES[func].slice(0, 3);
	return new Set(triad.map((t) => SCALE[t % SCALE.length] as number));
}

function isSonatinaStrong(offset: number): boolean {
	return Math.abs(offset) < 1e-9 || Math.abs(offset - 2) < 1e-9;
}

function sonatinaDegree(midi: number): number {
	for (let degree = 7; degree <= 14; degree += 1) {
		const octave = Math.floor(degree / SCALE.length);
		const expected =
			60 + octave * 12 + (SCALE[degree % SCALE.length] as number);
		if (expected === midi) {
			return degree;
		}
	}
	throw new Error(`Sonatina lead midi ${midi} outside violin degrees`);
}

describe("generative patterns", () => {
	test("diatonic patterns stay in-scale", () => {
		for (const id of ["sonatina", "ambient", "techno", "pop"] as const) {
			for (const seed of [1, 7, 42]) {
				const emitted = tones(id, seed);
				expect(emitted.length).toBeGreaterThan(0);
				for (const tone of emitted) {
					expect(SCALE).toContain(((tone.midi % 12) + 12) % 12);
					expectInLoop(id, tone);
				}
			}
		}
	});

	test("jazz tolerates chromatic approaches, b9s, and blue notes", () => {
		for (const seed of [1, 7, 42]) {
			const emitted = tones("jazz", seed);
			expect(emitted.length).toBeGreaterThan(0);
			for (const tone of emitted) {
				const pc = ((tone.midi % 12) + 12) % 12;
				const inScale = (SCALE as readonly number[]).includes(pc);
				const belowScale = (SCALE as readonly number[]).includes((pc + 1) % 12);
				expect(inScale || belowScale).toBe(true);
				expectInLoop("jazz", tone);
			}
		}
	});

	test("nocturne pairs an in-scale bass with an ornamented lead", () => {
		for (const seed of [1, 7, 42]) {
			for (const tone of bassLine("nocturne", seed)) {
				expect(SCALE).toContain(((tone.midi % 12) + 12) % 12);
				expectInLoop("nocturne", tone);
			}
			for (const tone of leadLine("nocturne", seed)) {
				const pc = ((tone.midi % 12) + 12) % 12;
				const inScale = (SCALE as readonly number[]).includes(pc);
				const belowScale = (SCALE as readonly number[]).includes((pc + 1) % 12);
				expect(inScale || belowScale).toBe(true);
				expectInLoop("nocturne", tone);
			}
		}
	});

	test("each genre exercises its own voices", () => {
		const expected: Record<GenreId, Voice[]> = {
			sonatina: ["bass", "lead"],
			nocturne: ["bass", "lead"],
			jazz: ["bass", "lead", "trumpet"],
			ambient: ["lead", "pad"],
			techno: ["bass", "lead"],
			pop: ["bass", "lead", "pad"],
		};
		for (const id of patternIds) {
			const voices = new Set(tones(id, 3).map((tone) => tone.voice));
			expect([...voices].sort()).toEqual(expected[id]);
		}
	});

	test("same seed replays the same loop", () => {
		for (const id of patternIds) {
			expect(patternForGenre(id)(mulberry32(9))).toEqual(
				patternForGenre(id)(mulberry32(9)),
			);
		}
	});

	test("different seeds diverge", () => {
		for (const id of patternIds) {
			expect(patternForGenre(id)(mulberry32(11))).not.toEqual(
				patternForGenre(id)(mulberry32(12)),
			);
		}
	});

	test("patternForGenre dispatches to the per-genre function", () => {
		const cases = [
			{ fn: sonatinaPattern, id: "sonatina" as GenreId },
			{ fn: nocturnePattern, id: "nocturne" as GenreId },
			{ fn: jazzPattern, id: "jazz" as GenreId },
			{ fn: ambientPattern, id: "ambient" as GenreId },
			{ fn: technoPattern, id: "techno" as GenreId },
			{ fn: popPattern, id: "pop" as GenreId },
		];
		for (const { fn, id } of cases) {
			expect(patternForGenre(id)(mulberry32(5))).toEqual(fn(mulberry32(5)));
		}
	});

	test("only jazz emits the trumpet voice", () => {
		for (const id of patternIds) {
			const events = patternForGenre(id)(mulberry32(3));
			const horns = events.filter(
				(event) => event.kind === "tone" && event.voice === "trumpet",
			);
			if (id === "jazz") {
				expect(horns.length).toBeGreaterThan(0);
			} else {
				expect(horns).toEqual([]);
			}
		}
	});
});

function toneEvent(midi: number, voice: Voice, time = 0): MusicEvent {
	return { duration: 0.45, kind: "tone", midi, time, velocity: 0.6, voice };
}

describe("jazz trumpet lead", () => {
	test("sings one monophonic line in range with a rest bar outside bar zero", () => {
		for (const seed of [1, 7, 42]) {
			const lead = trumpetLine(seed);
			expect(lead.length).toBeGreaterThan(0);
			const times = lead.map((tone) => tone.time);
			expect(new Set(times).size).toBe(times.length);
			for (const tone of lead) {
				expect(tone.midi).toBeGreaterThanOrEqual(72);
				expect(tone.midi).toBeLessThanOrEqual(84);
				expectInLoop("jazz", tone);
			}
			const rest = expectJazzRestOutsideZero(times);
			const compRest = expectJazzRestOutsideZero(
				compStabs(seed).map((stab) => stab.time),
			);
			expect(rest).not.toBe(compRest);
		}
	});

	test("opens on the bar-zero downbeat", () => {
		for (let seed = 0; seed < 50; seed += 1) {
			const lead = trumpetLine(seed);
			expect(lead.some((tone) => Math.abs(tone.time - 0) < 1e-9)).toBe(true);
		}
	});

	test("averages at least two notes per sounded bar", () => {
		let total = 0;
		const soundedBars = 3 * 50;
		for (let seed = 1; seed <= 50; seed += 1) {
			total += trumpetLine(seed).length;
		}
		expect(total / soundedBars).toBeGreaterThanOrEqual(2);
	});

	test("lands chord tones on strong beats", () => {
		let strongCount = 0;
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const progression = pickJazzProgression(mulberry32(seed));
			for (const tone of trumpetLine(seed)) {
				const base = Math.round(tone.time * 2) / 2;
				const offset = base - Math.floor(base / 4) * 4;
				const strong = Math.abs(offset) < 1e-9 || Math.abs(offset - 2) < 1e-9;
				if (!strong) {
					continue;
				}
				strongCount += 1;
				const bar = Math.floor(tone.time / 4);
				const allowed = jazzLeadPitchClasses(progression[bar] as JazzFunction);
				expect(allowed.has(pitchClass(tone.midi))).toBe(true);
			}
		}
		expect(strongCount).toBeGreaterThan(0);
	});

	test("resolves the loop with a long chord tone", () => {
		for (const seed of [1, 7, 42]) {
			const progression = pickJazzProgression(mulberry32(seed));
			const lead = trumpetLine(seed);
			const last = lead[lead.length - 1];
			if (last === undefined) {
				throw new Error("Missing final trumpet note");
			}
			expect(last.duration).toBeGreaterThanOrEqual(1.5);
			const bar = Math.floor(last.time / 4);
			const allowed = jazzLeadPitchClasses(progression[bar] as JazzFunction);
			expect(allowed.has(pitchClass(last.midi))).toBe(true);
		}
	});

	test("swings the upbeats", () => {
		for (const seed of [1, 7, 42]) {
			const lead = trumpetLine(seed);
			let swung = 0;
			for (const tone of lead) {
				const base = Math.round(tone.time * 2) / 2;
				const isOdd8th = Math.round(base * 2) % 2 === 1;
				expect(
					Math.abs(tone.time - base - (isOdd8th ? JAZZ_SWING : 0)),
				).toBeLessThan(1e-9);
				if (isOdd8th) {
					swung += 1;
				}
			}
			expect(swung).toBeGreaterThan(0);
		}
	});

	test("replays the same lead per seed", () => {
		expect(trumpetLine(9)).toEqual(trumpetLine(9));
		expect(trumpetLine(11)).not.toEqual(trumpetLine(12));
	});

	test("trumpet averages above the comp stabs", () => {
		const trumpet: Tone[] = [];
		const comp: Tone[] = [];
		for (let seed = 1; seed <= 50; seed += 1) {
			trumpet.push(...trumpetLine(seed));
			comp.push(...leadLine("jazz", seed));
		}
		expect(meanVelocity(comp)).toBeGreaterThanOrEqual(0.5);
		expect(meanVelocity(trumpet)).toBeGreaterThan(meanVelocity(comp));
	});
});

describe("orderEventsByTime", () => {
	test("sorts events by time without mutating the input", () => {
		const late = toneEvent(74, "lead", 14 * 0.25);
		const early = toneEvent(76, "lead", 3 * 0.25);
		const events: MusicEvent[] = [late, early];
		expect(orderEventsByTime(events).map((event) => event.time)).toEqual([
			3 * 0.25,
			14 * 0.25,
		]);
		expect(events).toEqual([late, early]);
	});
});

describe("polyphony demand", () => {
	function voiceKey(event: MusicEvent): string {
		return event.kind === "tone" ? `tone:${event.voice}` : event.kind;
	}

	function timesByVoice(events: readonly MusicEvent[]): Map<string, number[]> {
		const byVoice = new Map<string, number[]>();
		for (const event of events) {
			const key = voiceKey(event);
			byVoice.set(key, [...(byVoice.get(key) ?? []), event.time]);
		}
		return byVoice;
	}

	test("only polyphonic voices share identical time", () => {
		for (const id of patternIds) {
			for (let seed = 0; seed < 100; seed += 1) {
				const events = patternForGenre(id)(mulberry32(seed));
				for (const [key, times] of timesByVoice(events)) {
					if (new Set(times).size !== times.length) {
						const voice = key.startsWith("tone:")
							? (key.slice("tone:".length) as Voice)
							: null;
						expect(
							voice !== null && POLYPHONIC_VOICES.has(voice),
							`${id} seed ${seed} voice ${key} shares time`,
						).toBe(true);
					}
				}
			}
		}
	});

	test("ordered dispatch keeps each voice subsequence non-decreasing", () => {
		for (const id of patternIds) {
			for (let seed = 0; seed < 100; seed += 1) {
				const events = patternForGenre(id)(mulberry32(seed));
				for (const times of timesByVoice(orderEventsByTime(events)).values()) {
					expect(times).toEqual([...times].sort((a, b) => a - b));
				}
			}
		}
	});
});

describe("piano helpers", () => {
	test("progression picks one chord per bar from stock", () => {
		for (const bars of [2, 4, 8]) {
			for (const seed of [1, 7, 42]) {
				const progression = pickPianoProgression(mulberry32(seed), bars);
				expect(progression).toHaveLength(bars);
				for (const func of progression) {
					expect(["I", "vi", "IV", "V"]).toContain(func);
				}
				expect(pickPianoProgression(mulberry32(seed), bars)).toEqual(
					progression,
				);
			}
		}
	});

	test("progression ends with a cadence", () => {
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			for (const bars of [2, 4]) {
				const progression = pickPianoProgression(mulberry32(seed), bars);
				expect(["V", "I"]).toContain(progression[progression.length - 1]);
			}
		}
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const progression = pickPianoProgression(mulberry32(seed), 8);
			expect(progression[3]).toBe("V");
			expect(progression[7]).toBe("I");
		}
	});

	test("melody stepper lands chord tones on strong beats", () => {
		for (const func of ["I", "vi", "IV", "V"] as const) {
			for (const seed of [1, 7, 42]) {
				const rng = mulberry32(seed);
				const next = stepPianoMelody(rng, 10, func, true);
				expect(SEVENTH_TONES[func]).toContain(((next % 7) + 7) % 7);
			}
		}
	});

	test("melody stepper moves stepwise on weak beats", () => {
		for (const seed of [1, 7, 42]) {
			const rng = mulberry32(seed);
			let degree = 10;
			for (let i = 0; i < 16; i += 1) {
				const next = stepPianoMelody(rng, degree, "I", false);
				expect(Math.abs(next - degree)).toBeLessThanOrEqual(1);
				degree = next;
			}
		}
	});
});

describe("sonatina character", () => {
	test("spans the full 32-beat loop", () => {
		expect(LOOP_BEATS.sonatina).toBe(32);
		for (const seed of [1, 7, 42]) {
			const emitted = tones("sonatina", seed);
			expect(emitted.length).toBeGreaterThan(0);
			const times = emitted.map((tone) => tone.time);
			expect(Math.max(...times)).toBeLessThan(32);
			expect(Math.max(...times)).toBeGreaterThanOrEqual(30);
			const lastBar = emitted.filter((tone) => tone.time >= 28);
			expect(lastBar.length).toBeGreaterThan(0);
		}
	});

	test("bass runs Alberti groups with lowest-first contour", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("sonatina", seed);
			expect(bass.length).toBe(64);
			for (let bar = 0; bar < 8; bar += 1) {
				const pitches = bass
					.filter((tone) => tone.time >= bar * 4 && tone.time < bar * 4 + 4)
					.map((tone) => tone.midi);
				expect(pitches).toHaveLength(8);
				for (const group of [pitches.slice(0, 4), pitches.slice(4, 8)]) {
					expect(group[0]).toBe(Math.min(...group));
				}
			}
		}
	});

	test("hits half cadence at bar 4 and authentic cadence at bar 8", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("sonatina", seed);
			const atBar = (bar: number): number => {
				const tone = bass.find(
					(candidate) => Math.abs(candidate.time - bar * 4) < 1e-9,
				);
				if (tone === undefined) {
					throw new Error(`Missing bass downbeat at bar ${bar}`);
				}
				return tone.midi;
			};
			expect(atBar(3) % 12).toBe(7);
			expect(atBar(7) % 12).toBe(0);
		}
	});

	test("lead averages above the Alberti bass", () => {
		const lead: Tone[] = [];
		const bass: Tone[] = [];
		for (let seed = 1; seed <= 50; seed += 1) {
			lead.push(...leadLine("sonatina", seed));
			bass.push(...bassLine("sonatina", seed));
		}
		expect(meanVelocity(lead)).toBeGreaterThan(meanVelocity(bass));
	});
	// Lead durations are articulated at 0.9 of the written value.
	const quarter = 0.9;
	const halfNote = 1.8;
	const eighth = 0.45;

	function leadInBar(lead: Tone[], bar: number): Tone[] {
		return lead
			.filter((tone) => tone.time >= bar * 4 && tone.time < bar * 4 + 4)
			.sort((a, b) => a.time - b.time);
	}

	function trailingRest(lead: Tone[], bar: number): number {
		const inBar = leadInBar(lead, bar);
		const last = inBar[inBar.length - 1];
		if (last === undefined) {
			throw new Error("Missing cadential final note");
		}
		return bar * 4 + 4 - (last.time + last.duration);
	}

	function widestLeadGap(lead: Tone[]): number {
		let widest = 0;
		for (let index = 1; index < lead.length; index += 1) {
			const prev = lead[index - 1];
			const next = lead[index];
			if (prev === undefined || next === undefined) {
				throw new Error("Missing lead tone");
			}
			widest = Math.max(widest, next.time - (prev.time + prev.duration));
		}
		const first = lead[0];
		const last = lead[lead.length - 1];
		if (first === undefined || last === undefined) {
			throw new Error("Missing lead tone");
		}
		return Math.max(
			widest,
			first.time + LOOP_BEATS.sonatina - (last.time + last.duration),
		);
	}

	test("sings statement bars in quarters and halves", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			for (const bar of [0, 4]) {
				const inBar = leadInBar(lead, bar);
				expect(inBar.length).toBeGreaterThan(0);
				for (const tone of inBar) {
					expect(
						Math.abs(tone.duration - quarter) < 1e-9 ||
							Math.abs(tone.duration - halfNote) < 1e-9,
					).toBe(true);
				}
			}
		}
	});

	test("moves motion bars with eighth pairs", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			for (const bar of [1, 2, 5, 6]) {
				const inBar = leadInBar(lead, bar);
				expect(inBar.length).toBeGreaterThan(0);
				expect(
					inBar.filter((tone) => Math.abs(tone.duration - eighth) < 1e-9)
						.length,
				).toBeGreaterThanOrEqual(2);
			}
		}
	});

	test("breathes through the half cadence and sustains the final", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			expect(trailingRest(lead, 3)).toBeGreaterThanOrEqual(1 - 1e-9);
			const final = leadInBar(lead, 7);
			const last = final[final.length - 1];
			if (last === undefined) {
				throw new Error("Missing cadential final note");
			}
			expect(last.duration).toBeGreaterThanOrEqual(halfNote);
			expect(
				Math.max(trailingRest(lead, 3), trailingRest(lead, 7)),
			).toBeGreaterThanOrEqual(1 - 1e-9);
		}
	});

	test("varies lead durations with eighths in every loop", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			const distinct = new Set(
				lead.map((tone) => Math.round(tone.duration * 100) / 100),
			);
			expect(distinct.size).toBeGreaterThanOrEqual(3);
			expect(lead.some((tone) => Math.abs(tone.duration - eighth) < 1e-9)).toBe(
				true,
			);
		}
	});

	test("keeps every lead breath short", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			expect(lead.length).toBeGreaterThan(1);
			expect(widestLeadGap(lead)).toBeLessThanOrEqual(1.5 + 1e-9);
		}
	});

	test("lands triad chord tones on strong beats", () => {
		let strongCount = 0;
		for (let seed = 1; seed <= 50; seed += 1) {
			const progression = pickPianoProgression(mulberry32(seed), 8);
			for (const tone of leadLine("sonatina", seed)) {
				const bar = Math.floor(tone.time / 4);
				const offset = tone.time - bar * 4;
				if (!isSonatinaStrong(offset)) {
					continue;
				}
				strongCount += 1;
				const func = progression[bar];
				if (func === undefined) {
					throw new Error("Missing sonatina bar function");
				}
				expect(sonatinaPitchClasses(func).has(pitchClass(tone.midi))).toBe(
					true,
				);
			}
		}
		expect(strongCount).toBeGreaterThan(0);
	});

	test("fills weak beats stepwise between anchors", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const progression = pickPianoProgression(mulberry32(seed), 8);
			const lead = leadLine("sonatina", seed);
			const degrees = lead.map((tone) => sonatinaDegree(tone.midi));
			for (const [index, tone] of lead.entries()) {
				const bar = Math.floor(tone.time / 4);
				const offset = tone.time - bar * 4;
				if (isSonatinaStrong(offset)) {
					continue;
				}
				const func = progression[bar];
				if (func === undefined) {
					throw new Error("Missing sonatina bar function");
				}
				const degree = degrees[index];
				if (degree === undefined) {
					throw new Error("Missing sonatina weak degree");
				}
				if (sonatinaPitchClasses(func).has(pitchClass(tone.midi))) {
					continue;
				}
				const prev = degrees[index - 1];
				const next = degrees[index + 1];
				if (prev === undefined || next === undefined) {
					throw new Error("Sonatina weak has no surrounding anchors");
				}
				expect(Math.abs(degree - prev)).toBeLessThanOrEqual(1);
				expect(Math.abs(degree - next)).toBeLessThanOrEqual(1);
			}
		}
	});

	test("bounds melodic leaps to a fourth", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			expect(lead.length).toBeGreaterThan(1);
			for (let index = 1; index < lead.length; index += 1) {
				const prev = lead[index - 1]?.midi ?? 0;
				const next = lead[index]?.midi ?? 0;
				expect(Math.abs(next - prev)).toBeLessThanOrEqual(5);
			}
		}
	});

	test("never repeats the same pitch three times in a row", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("sonatina", seed);
			expect(lead.length).toBeGreaterThan(2);
			for (let index = 2; index < lead.length; index += 1) {
				const a = lead[index - 2]?.midi;
				const b = lead[index - 1]?.midi;
				const c = lead[index]?.midi;
				expect(a === b && b === c).toBe(false);
			}
		}
	});
});

describe("jazz turnaround form", () => {
	test("picks a four-bar turnaround with a ii–V motion", () => {
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const progression = pickJazzProgression(mulberry32(seed));
			expect(progression).toHaveLength(4);
			for (const func of progression) {
				expect(["I", "vi", "ii", "V"]).toContain(func);
			}
			const iiV = progression.some(
				(func, index) =>
					func === "ii" &&
					progression[(index + 1) % progression.length] === "V",
			);
			expect(iiV).toBe(true);
			expect(pickJazzProgression(mulberry32(seed))).toEqual(progression);
		}
	});

	test("spans the full 16-beat loop with one chord per bar", () => {
		expect(LOOP_BEATS.jazz).toBe(16);
		for (const seed of [1, 7, 42]) {
			const emitted = tones("jazz", seed);
			expect(emitted.length).toBeGreaterThan(0);
			const times = emitted.map((tone) => tone.time);
			expect(Math.max(...times)).toBeLessThan(16);
			expect(Math.max(...times)).toBeGreaterThanOrEqual(14);
			const lastBar = emitted.filter((tone) => tone.time >= 12);
			expect(lastBar.length).toBeGreaterThan(0);
		}
	});
});

describe("jazz bass", () => {
	test("walks quarters with roots on the downbeats", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("jazz", seed);
			expect(bass).toHaveLength(16);
			for (const tone of bass) {
				expect(Math.abs(tone.time - Math.round(tone.time))).toBeLessThan(1e-9);
				expectInLoop("jazz", tone);
			}
			const progression = pickJazzProgression(mulberry32(seed));
			const downs = jazzDownbeats(seed);
			expect(downs).toHaveLength(4);
			for (const [bar, tone] of downs.entries()) {
				expect(Math.abs(tone.time - bar * 4)).toBeLessThan(1e-9);
				expect(tone.midi).toBeGreaterThanOrEqual(29);
				expect(tone.midi).toBeLessThanOrEqual(48);
				expect(pitchClass(tone.midi)).toBe(
					JAZZ_ROOT_PCS[progression[bar] as JazzFunction],
				);
			}
		}
	});

	test("consecutive downbeats move smoothly", () => {
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const downs = jazzDownbeats(seed);
			for (let index = 1; index < downs.length; index += 1) {
				const prev = downs[index - 1]?.midi ?? 0;
				const next = downs[index]?.midi ?? 0;
				expect(Math.abs(next - prev)).toBeLessThanOrEqual(7);
			}
		}
	});

	test("beat-3 approaches land within two semitones of the next root", () => {
		const seeds = [1, 7, 42, 11, 12, 13];
		let chromatic = 0;
		for (const seed of seeds) {
			const bass = bassLine("jazz", seed);
			const downs = jazzDownbeats(seed);
			for (let bar = 0; bar < 4; bar += 1) {
				const approach = bass.find(
					(tone) => Math.abs(tone.time - (bar * 4 + 3)) < 1e-9,
				);
				const next =
					downs[(bar + 1) % downs.length]?.midi ??
					(() => {
						throw new Error("Missing next downbeat");
					})();
				if (approach === undefined) {
					throw new Error(`Missing beat-3 approach in bar ${bar}`);
				}
				expect(Math.abs(approach.midi - next)).toBeLessThanOrEqual(2);
				if (Math.abs(approach.midi - next) === 1) {
					chromatic += 1;
				}
			}
		}
		expect(chromatic).toBeGreaterThan(0);
		expect(chromatic).toBeLessThan(seeds.length * 4);
	});

	test("replays the same walk per seed", () => {
		expect(bassLine("jazz", 9)).toEqual(bassLine("jazz", 9));
		expect(bassLine("jazz", 11)).not.toEqual(bassLine("jazz", 12));
	});
});

describe("jazz comp", () => {
	test("plays three or four stabs per bar with one rest bar outside bar zero", () => {
		for (const seed of [1, 7, 42]) {
			const stabs = compStabs(seed);
			expect(stabs.length).toBeGreaterThan(0);
			const sounded = stabs.filter(
				(stab) => stab.time >= 0 && stab.time < LOOP_BEATS.jazz,
			);
			expect(sounded).toHaveLength(stabs.length);
			expectJazzRestOutsideZero(stabs.map((stab) => stab.time));
			for (let bar = 0; bar < 4; bar += 1) {
				const inBar = stabs.filter(
					(stab) => stab.time >= bar * 4 && stab.time < bar * 4 + 4,
				);
				if (inBar.length === 0) {
					continue;
				}
				expect(inBar.length).toBeGreaterThanOrEqual(3);
				expect(inBar.length).toBeLessThanOrEqual(4);
				for (const stab of inBar) {
					expect(stab.midi).toHaveLength(3);
				}
			}
		}
	});

	test("opens on the bar-zero downbeat", () => {
		for (let seed = 0; seed < 50; seed += 1) {
			const stabs = compStabs(seed);
			const downbeat = stabs.some((stab) => Math.abs(stab.time - 0) < 1e-9);
			expect(downbeat).toBe(true);
		}
	});

	test("swings odd-8th stabs with a majority off the grid", () => {
		for (const seed of [1, 7, 42]) {
			const stabs = compStabs(seed);
			let off = 0;
			for (const stab of stabs) {
				const base = Math.round(stab.time * 2) / 2;
				const isOdd8th = Math.round(base * 2) % 2 === 1;
				expect(
					Math.abs(stab.time - base - (isOdd8th ? JAZZ_SWING : 0)),
				).toBeLessThan(1e-9);
				if (Math.abs(stab.time * 2 - Math.round(stab.time * 2)) > 1e-9) {
					off += 1;
				}
			}
			expect(off).toBeGreaterThan(stabs.length / 2);
		}
	});

	test("voicings spell rootless 3rds, 7ths, and colors in range", () => {
		for (const seed of [1, 7, 42]) {
			const progression = pickJazzProgression(mulberry32(seed));
			for (const stab of compStabs(seed)) {
				const bar = Math.floor(stab.time / 4);
				const allowed = jazzCompPitchClasses(progression[bar] as JazzFunction);
				for (const midi of stab.midi) {
					expect(midi).toBeGreaterThanOrEqual(60);
					expect(midi).toBeLessThanOrEqual(77);
					expect(allowed.has(pitchClass(midi))).toBe(true);
				}
			}
		}
	});

	test("voice-leads smoothly between consecutive stabs", () => {
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const stabs = compStabs(seed);
			expect(stabs.length).toBeGreaterThan(1);
			for (let index = 1; index <= stabs.length; index += 1) {
				const prev = stabs[index - 1]?.midi ?? [];
				const next = stabs[index % stabs.length]?.midi ?? [];
				for (const [voice, midi] of next.entries()) {
					expect(Math.abs(midi - (prev[voice] ?? NaN))).toBeLessThanOrEqual(4);
				}
			}
		}
	});
});

describe("nocturne character", () => {
	function expectCrushedGraces(lead: Tone[]): void {
		for (let index = 0; index < lead.length; index += 1) {
			const tone = lead[index];
			if (tone === undefined) {
				throw new Error("Missing lead tone");
			}
			const pc = ((tone.midi % 12) + 12) % 12;
			if ((SCALE as readonly number[]).includes(pc)) {
				continue;
			}
			expect((SCALE as readonly number[]).includes((pc + 1) % 12)).toBe(true);
			const next = lead[index + 1];
			if (next === undefined) {
				throw new Error("Ornament has no resolution");
			}
			expect(next.midi - tone.midi).toBe(1);
			expect(next.time - tone.time).toBeLessThanOrEqual(0.3);
		}
	}

	test("bass rolls on triplet offsets", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("nocturne", seed);
			const triplets = bass.filter(
				(tone) =>
					Math.abs(tone.time * 3 - Math.round(tone.time * 3)) < 1e-9 &&
					Math.abs(tone.time * 2 - Math.round(tone.time * 2)) > 1e-9,
			);
			expect(triplets.length).toBeGreaterThan(0);
		}
	});

	test("chromatic lead tones are crushed graces resolving fast", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			expectCrushedGraces(leadLine("nocturne", seed));
		}
	});

	test("mid-phrase velocity arches above the edges", () => {
		for (const seed of [1, 7, 42]) {
			const lead = leadLine("nocturne", seed);
			const inHalf = (time: number, half: number): boolean =>
				time >= half * 8 && time < half * 8 + 8;
			for (const half of [0, 1]) {
				const middle = lead.filter((tone) => {
					const t = tone.time - half * 8;
					return inHalf(tone.time, half) && t >= 2 && t < 6;
				});
				const edges = lead.filter((tone) => {
					const t = tone.time - half * 8;
					return (
						inHalf(tone.time, half) && ((t >= 0 && t < 2) || (t >= 6 && t < 8))
					);
				});
				const mean = (group: { velocity: number }[]): number =>
					group.reduce((sum, tone) => sum + tone.velocity, 0) / group.length;
				expect(middle.length).toBeGreaterThan(0);
				expect(edges.length).toBeGreaterThan(0);
				expect(mean(middle)).toBeGreaterThan(mean(edges));
			}
		}
	});

	test("final melody note is the longest", () => {
		for (const seed of [1, 7, 42]) {
			const lead = leadLine("nocturne", seed);
			const last = lead[lead.length - 1];
			if (last === undefined) {
				throw new Error("Missing final lead tone");
			}
			for (const tone of lead.slice(0, -1)) {
				expect(last.duration).toBeGreaterThan(tone.duration);
			}
		}
	});

	test("lead sits on the quarter-beat grid", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			for (const tone of leadLine("nocturne", seed)) {
				expect(
					Math.abs(tone.time * 4 - Math.round(tone.time * 4)),
				).toBeLessThan(1e-9);
			}
		}
	});

	test("lead moves in eighths", () => {
		let heardFast = false;
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("nocturne", seed);
			// Ignore the chromatic grace itself so a 0.25-beat ornament
			// cannot stand in for real eighth-note motion.
			const diatonic = lead.filter((tone) =>
				(SCALE as readonly number[]).includes(((tone.midi % 12) + 12) % 12),
			);
			for (let index = 1; index < diatonic.length; index += 1) {
				const previous = diatonic[index - 1];
				const current = diatonic[index];
				if (previous === undefined || current === undefined) {
					throw new Error("Missing diatonic lead tone");
				}
				if (current.time - previous.time <= 0.5 + 1e-9) {
					heardFast = true;
				}
			}
		}
		expect(heardFast).toBe(true);
	});
});

describe("ambient character", () => {
	function barPitchClasses(pads: Tone[], bar: number): number[] {
		// The drone doubles the bar-0 root, so dedupe to a pitch-class set.
		return [
			...new Set(
				pads
					.filter((tone) => tone.time === bar * 4)
					.map((tone) => ((tone.midi % 12) + 12) % 12),
			),
		].sort((a, b) => a - b);
	}

	function barRoot(pads: Tone[], bar: number): number {
		const midis = pads
			.filter((tone) => tone.time === bar * 4)
			.map((tone) => tone.midi);
		return ((Math.min(...midis) % 12) + 12) % 12;
	}

	test("hovers for two bars then moves to a cadence", () => {
		for (const seed of [1, 7, 42]) {
			const pads = padLine("ambient", seed);
			expect(barPitchClasses(pads, 0)).toEqual(barPitchClasses(pads, 1));
			expect(barPitchClasses(pads, 2)).not.toEqual(barPitchClasses(pads, 0));
			expect([0, 7]).toContain(barRoot(pads, 3));
		}
	});

	test("sustains overlapping pads over a full-loop drone", () => {
		for (const seed of [1, 7, 42]) {
			const pads = padLine("ambient", seed);
			const drone = pads.find((tone) => tone.duration === LOOP_BEATS.ambient);
			if (drone === undefined) {
				throw new Error("Missing ambient drone");
			}
			expect(drone.time).toBe(0);
			expect(drone.midi).toBe(Math.min(...pads.map((tone) => tone.midi)));
			expect(drone.velocity).toBeLessThanOrEqual(0.25);
			for (const tone of pads) {
				if (tone.duration === LOOP_BEATS.ambient) {
					continue;
				}
				expect(tone.duration).toBeGreaterThan(4);
			}
		}
	});

	test("lead emits 1-3 sparse pentatonic pings", () => {
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const lead = leadLine("ambient", seed);
			expect(lead.length).toBeGreaterThanOrEqual(1);
			expect(lead.length).toBeLessThanOrEqual(3);
			for (let index = 1; index < lead.length; index += 1) {
				const previous = lead[index - 1];
				const current = lead[index];
				if (previous === undefined || current === undefined) {
					throw new Error("Missing lead ping");
				}
				expect(current.time).toBeGreaterThan(previous.time);
				expect(current.time - previous.time).toBeGreaterThanOrEqual(3);
			}
			for (const tone of lead) {
				expect(tone.duration).toBeGreaterThanOrEqual(2);
				expect(PENTATONIC).toContain(((tone.midi % 12) + 12) % 12);
				expect(SCALE).toContain(((tone.midi % 12) + 12) % 12);
				expectInLoop("ambient", tone);
			}
		}
	});

	test("lead swells mid-phrase above the edges", () => {
		const mids: Tone[] = [];
		const edges: Tone[] = [];
		for (let seed = 1; seed <= 30; seed += 1) {
			for (const tone of leadLine("ambient", seed)) {
				const phase = tone.time % 8;
				if (phase >= 3 && phase < 6) {
					mids.push(tone);
				} else {
					edges.push(tone);
				}
			}
		}
		expect(mids.length).toBeGreaterThan(0);
		expect(edges.length).toBeGreaterThan(0);
		const mean = (group: Tone[]): number =>
			group.reduce((sum, tone) => sum + tone.velocity, 0) / group.length;
		expect(mean(mids)).toBeGreaterThan(mean(edges));
	});
});

describe("pop character", () => {
	const POP_BASS_ROOTS: Record<PianoFunction, number> = {
		I: 48,
		vi: 45,
		IV: 41,
		V: 43,
	};
	const POP_TRIADS: Record<PianoFunction, Set<number>> = {
		I: new Set([0, 4, 7]),
		vi: new Set([9, 0, 4]),
		IV: new Set([5, 9, 0]),
		V: new Set([7, 11, 2]),
	};

	function popCompStabs(seed: number): { midi: number[]; time: number }[] {
		const byTime = new Map<number, number[]>();
		for (const tone of padLine("pop", seed)) {
			const group = byTime.get(tone.time) ?? [];
			group.push(tone.midi);
			byTime.set(tone.time, group);
		}
		return [...byTime.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([time, midi]) => ({ midi: [...midi].sort((a, b) => a - b), time }));
	}

	function isPopStrong(offset: number): boolean {
		return Math.abs(offset) < 1e-9 || Math.abs(offset - 2) < 1e-9;
	}

	test("spans the full 16-beat loop", () => {
		expect(LOOP_BEATS.pop).toBe(16);
		for (const seed of [1, 7, 42]) {
			const events = popPattern(mulberry32(seed));
			expect(events.length).toBeGreaterThan(0);
			const times = events.map((event) => event.time);
			expect(Math.max(...times)).toBeGreaterThanOrEqual(14);
			expect(Math.max(...times)).toBeLessThan(16);
			const lastBar = events.filter((event) => event.time >= 12);
			expect(lastBar.length).toBeGreaterThan(0);
		}
	});

	test("cello rolls eighth-note roots with octave motion", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("pop", seed);
			expect(bass).toHaveLength(32);
			const progression = pickPianoProgression(mulberry32(seed), 4);
			for (let bar = 0; bar < 4; bar += 1) {
				const root = POP_BASS_ROOTS[progression[bar] as PianoFunction];
				const inBar = bass.filter(
					(tone) => tone.time >= bar * 4 && tone.time < bar * 4 + 4,
				);
				expect(inBar).toHaveLength(8);
				const downbeat = inBar[0];
				if (downbeat === undefined) {
					throw new Error(`Missing pop downbeat in bar ${bar}`);
				}
				expect(downbeat.midi).toBe(root);
				for (const [step, tone] of inBar.entries()) {
					expect(Math.abs(tone.time - (bar * 4 + step * 0.5))).toBeLessThan(
						1e-9,
					);
					expect([root, root + 7, root + 12]).toContain(tone.midi);
					expect(tone.midi).toBeGreaterThanOrEqual(36);
					expect(tone.midi).toBeLessThanOrEqual(60);
					if (step > 0) {
						expect(downbeat.velocity).toBeGreaterThan(tone.velocity);
					}
				}
			}
		}
	});

	test("piano comps two or three stabs per bar from the bar triad", () => {
		for (const seed of [1, 7, 42]) {
			const progression = pickPianoProgression(mulberry32(seed), 4);
			const stabs = popCompStabs(seed);
			expect(stabs.length).toBeGreaterThanOrEqual(8);
			expect(stabs.length).toBeLessThanOrEqual(12);
			for (let bar = 0; bar < 4; bar += 1) {
				const inBar = stabs.filter(
					(stab) => stab.time >= bar * 4 && stab.time < bar * 4 + 4,
				);
				expect(inBar.length).toBeGreaterThanOrEqual(2);
				expect(inBar.length).toBeLessThanOrEqual(3);
				const allowed = POP_TRIADS[progression[bar] as PianoFunction];
				for (const stab of inBar) {
					expect(stab.midi).toHaveLength(3);
					for (const midi of stab.midi) {
						expect(midi).toBeGreaterThanOrEqual(60);
						expect(midi).toBeLessThanOrEqual(72);
						expect(allowed.has(pitchClass(midi))).toBe(true);
					}
				}
			}
		}
	});

	test("voice-leads smoothly between consecutive stabs", () => {
		for (let seed = 1; seed <= 50; seed += 1) {
			const stabs = popCompStabs(seed);
			expect(stabs.length).toBeGreaterThan(1);
			for (let index = 1; index <= stabs.length; index += 1) {
				const prev = stabs[index - 1]?.midi ?? [];
				const next = stabs[index % stabs.length]?.midi ?? [];
				for (const [voice, midi] of next.entries()) {
					expect(Math.abs(midi - (prev[voice] ?? NaN))).toBeLessThanOrEqual(4);
				}
			}
		}
	});

	test("stabs vary by seed but never go silent", () => {
		const slotsBySeed = new Set<string>();
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const stabs = popCompStabs(seed);
			expect(stabs.length).toBeGreaterThanOrEqual(8);
			slotsBySeed.add(
				JSON.stringify(stabs.map((stab) => stab.time).sort((a, b) => a - b)),
			);
		}
		expect(slotsBySeed.size).toBeGreaterThan(1);
	});

	test("sings one or two notes per bar", () => {
		for (const seed of [1, 7, 42]) {
			const lead = leadLine("pop", seed);
			for (let bar = 0; bar < 4; bar += 1) {
				const inBar = lead.filter(
					(tone) => tone.time >= bar * 4 && tone.time < bar * 4 + 4,
				);
				expect(inBar.length).toBeGreaterThanOrEqual(1);
				expect(inBar.length).toBeLessThanOrEqual(2);
			}
		}
	});

	test("lands triad chord tones on strong beats", () => {
		let strongCount = 0;
		for (let seed = 1; seed <= 50; seed += 1) {
			const progression = pickPianoProgression(mulberry32(seed), 4);
			for (const tone of leadLine("pop", seed)) {
				if (tone.time === 12) {
					continue;
				}
				const bar = Math.floor(tone.time / 4);
				const offset = tone.time - bar * 4;
				if (!isPopStrong(offset)) {
					continue;
				}
				strongCount += 1;
				const allowed = POP_TRIADS[progression[bar] as PianoFunction];
				expect(allowed.has(pitchClass(tone.midi))).toBe(true);
			}
		}
		expect(strongCount).toBeGreaterThan(0);
	});

	test("fills weak beats stepwise from the previous note", () => {
		let weakCount = 0;
		for (let seed = 1; seed <= 50; seed += 1) {
			const lead = leadLine("pop", seed);
			for (const [index, tone] of lead.entries()) {
				const bar = Math.floor(tone.time / 4);
				const offset = tone.time - bar * 4;
				if (isPopStrong(offset)) {
					continue;
				}
				weakCount += 1;
				const prev = lead[index - 1];
				if (prev === undefined) {
					throw new Error("Pop weak has no previous note");
				}
				expect(Math.abs(tone.midi - prev.midi)).toBeLessThanOrEqual(2);
			}
		}
		expect(weakCount).toBeGreaterThan(0);
	});

	test("resolves the loop with a long tonic note", () => {
		for (const seed of [1, 7, 42]) {
			const lead = leadLine("pop", seed);
			const last = lead[lead.length - 1];
			if (last === undefined) {
				throw new Error("Missing final pop note");
			}
			expect(last.time).toBe(12);
			expect(last.duration).toBeGreaterThanOrEqual(3);
			for (const tone of lead.slice(0, -1)) {
				expect(last.duration).toBeGreaterThan(tone.duration);
			}
		}
	});

	test("drums keep a soft backbeat on the grid", () => {
		for (const seed of [1, 7, 42]) {
			const events = popPattern(mulberry32(seed));
			const kicks = events
				.filter((event) => event.kind === "kick")
				.sort((a, b) => a.time - b.time);
			expect(kicks.map((event) => event.time)).toEqual([
				0, 2, 4, 6, 8, 10, 12, 14,
			]);
			for (const event of kicks) {
				expect(event.velocity).toBe(event.time % 4 === 0 ? 0.7 : 0.6);
			}
			const claps = events
				.filter((event) => event.kind === "clap")
				.sort((a, b) => a.time - b.time);
			expect(claps.map((event) => event.time)).toEqual([
				1, 3, 5, 7, 9, 11, 13, 15,
			]);
			for (const event of claps) {
				expect(event.velocity).toBe(0.5);
			}
			const hats = events
				.filter((event) => event.kind === "hat")
				.sort((a, b) => a.time - b.time);
			expect(hats).toHaveLength(16);
			expect(hats.map((event) => event.time)).toEqual(
				Array.from({ length: 16 }, (_, beat) => beat + 0.5),
			);
			for (const event of hats) {
				const oddBeat = Math.floor(event.time) % 2 === 1;
				expect(event.velocity).toBe(oddBeat ? 0.45 : 0.35);
			}
		}
	});

	test("keeps the groove softer than techno", () => {
		for (const seed of [1, 7, 42]) {
			const pop = popPattern(mulberry32(seed));
			const techno = technoPattern(mulberry32(seed));
			for (const kind of ["kick", "hat", "clap"] as const) {
				const popMax = Math.max(
					...pop
						.filter((event) => event.kind === kind)
						.map((event) => event.velocity),
				);
				const technoMin = Math.min(
					...techno
						.filter((event) => event.kind === kind)
						.map((event) => event.velocity),
				);
				expect(popMax).toBeLessThan(technoMin);
			}
		}
	});
});

describe("techno character", () => {
	const TECHNO_BASS_ROOTS = [33, 29, 36, 31];
	const TECHNO_TRIADS: Record<number, number[]> = {
		0: [81, 84, 88],
		1: [77, 81, 84],
		2: [72, 76, 79],
		3: [79, 83, 86],
	};
	const STAB_SLOTS = [1.5, 3.5, 5.5, 7.5, 9.5, 11.5, 13.5, 15.5];

	function technoEvents(seed: number): MusicEvent[] {
		return technoPattern(mulberry32(seed));
	}

	test("spans the full 16-beat loop", () => {
		expect(LOOP_BEATS.techno).toBe(16);
		for (const seed of [1, 7, 42]) {
			const events = technoEvents(seed);
			expect(events.length).toBeGreaterThan(0);
			for (const event of events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(16);
			}
			const times = events.map((event) => event.time);
			expect(Math.max(...times)).toBeGreaterThanOrEqual(15.5);
		}
	});

	test("kick lands on every quarter with bar accents", () => {
		for (const seed of [1, 7, 42]) {
			const kicks = technoEvents(seed).filter((event) => event.kind === "kick");
			const times = kicks.map((event) => event.time).sort((a, b) => a - b);
			expect(times).toEqual(Array.from({ length: 16 }, (_, beat) => beat));
			for (const event of kicks) {
				expect(event.velocity).toBe(event.time % 4 === 0 ? 1 : 0.9);
			}
		}
	});

	test("claps exactly on the 2 and 4 of each bar", () => {
		for (const seed of [1, 7, 42]) {
			const claps = technoEvents(seed).filter((event) => event.kind === "clap");
			const times = claps.map((event) => event.time).sort((a, b) => a - b);
			expect(times).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
			for (const event of claps) {
				expect(event.velocity).toBe(0.8);
			}
		}
	});

	test("hats sit on every offbeat 8th with accents", () => {
		for (const seed of [1, 7, 42]) {
			const sorted = technoEvents(seed)
				.filter((event) => event.kind === "hat")
				.sort((a, b) => a.time - b.time);
			expect(sorted).toHaveLength(16);
			expect(sorted.map((event) => event.time)).toEqual(
				Array.from({ length: 16 }, (_, beat) => beat + 0.5),
			);
			for (const event of sorted) {
				const oddBeat = Math.floor(event.time) % 2 === 1;
				expect(event.velocity).toBe(oddBeat ? 0.75 : 0.6);
			}
		}
	});

	test("bass rolls on the 16th grid with per-bar roots", () => {
		for (const seed of [1, 7, 42]) {
			const bass = bassLine("techno", seed);
			expect(bass).toHaveLength(64);
			for (let step = 0; step < 64; step += 1) {
				const tone = bass.find(
					(candidate) => Math.abs(candidate.time - step * 0.25) < 1e-9,
				);
				if (tone === undefined) {
					throw new Error(`Missing bass 16th at step ${step}`);
				}
				const root = TECHNO_BASS_ROOTS[Math.floor(step / 16)];
				if (root === undefined) {
					throw new Error("Missing techno bar root");
				}
				expect([root, root + 12]).toContain(tone.midi);
				expect(tone.velocity).toBe(step % 4 === 0 ? 0.7 : 0.45);
				expect(tone.duration).toBe(0.22);
				if (step % 8 === 7) {
					expect(tone.midi).toBe(root + 12);
				}
			}
		}
	});

	test("stabs spell the bar chord on offbeats", () => {
		for (const seed of [1, 7, 42]) {
			const stabs = leadLine("techno", seed);
			expect(stabs.length).toBeGreaterThanOrEqual(6);
			expect(stabs.length % 3).toBe(0);
			for (const stab of stabs) {
				expect(STAB_SLOTS).toContain(stab.time);
				expect(stab.duration).toBe(0.18);
				expect(stab.velocity).toBe(0.5);
				const bar = Math.floor(stab.time / 4);
				expect(TECHNO_TRIADS[bar]).toContain(stab.midi);
			}
			const byTime = new Map<number, number[]>();
			for (const stab of stabs) {
				const group = byTime.get(stab.time) ?? [];
				group.push(stab.midi);
				byTime.set(stab.time, group);
			}
			for (const [time, midis] of byTime) {
				const bar = Math.floor(time / 4);
				expect([...midis].sort((a, b) => a - b)).toEqual(TECHNO_TRIADS[bar]);
			}
		}
	});

	test("stabs vary by seed but never go silent", () => {
		const slotsBySeed = new Set<string>();
		for (const seed of [1, 7, 42, 11, 12, 13]) {
			const stabs = leadLine("techno", seed);
			expect(stabs.length).toBeGreaterThanOrEqual(6);
			slotsBySeed.add(
				JSON.stringify([...new Set(stabs.map((stab) => stab.time))].sort()),
			);
		}
		expect(slotsBySeed.size).toBeGreaterThan(1);
	});
});
