import { describe, expect, test } from "vitest";
import { compositionForGenre, orderEventsByTime } from "../compositions";
import { expectDispatchedInOrder, recordDispatch } from "../fakeTone";
import { nearestSampleMidi, SAMPLE_MAPS } from "../samples";
import { carolCharacter } from "./character";
import { type CarolResult, composeCarol } from "./compose";
import {
	CAROL_A_BARS_MAX,
	CAROL_A_BARS_MIN,
	CAROL_B_BARS_MAX,
	CAROL_B_BARS_MIN,
	CAROL_TAG_BARS_MAX,
	CAROL_TAG_BARS_MIN,
	CAROL_TEMPO_MAX,
	CAROL_TEMPO_MIN,
	CAROLS,
	type CarolMotif,
	carolBeatsRange,
	headBeatsFor,
	motifHead,
	motifTail,
	tailBeatsFor,
	transpose,
} from "./theory";

const SEEDS = Array.from({ length: 50 }, (_, index) => index + 1);

function pc(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function leadMidisIn(
	result: CarolResult,
	fromBeat: number,
	toBeat: number,
): number[] {
	return result.events
		.filter(
			(event) =>
				event.kind === "tone" &&
				event.voice === "lead" &&
				event.time >= fromBeat &&
				event.time < toBeat,
		)
		.sort((a, b) => a.time - b.time)
		.map((event) => (event.kind === "tone" ? event.midi : 0));
}

function protagonistMotifMidis(result: CarolResult): number[] {
	return transpose(
		(CAROLS[result.selection.protagonist] as CarolMotif).offsets,
		result.tonics.middleLead,
	);
}

// The reprise close restates the protagonist tail, sized by aBars.
function protagonistTailMidis(result: CarolResult): number[] {
	const motif = CAROLS[result.selection.protagonist] as CarolMotif;
	const tail = motifTail(motif, tailBeatsFor(result.sections.aBars));
	return transpose(tail.offsets, result.tonics.outerLead);
}

function bassMidisIn(
	result: CarolResult,
	fromBeat: number,
	toBeat: number,
): number[] {
	return result.events
		.filter(
			(event) =>
				event.kind === "tone" &&
				event.voice === "bass" &&
				event.time >= fromBeat &&
				event.time < toBeat,
		)
		.sort((a, b) => a.time - b.time)
		.map((event) => (event.kind === "tone" ? event.midi : 0));
}

function outerSectionsOf(
	result: CarolResult,
): { bars: number; start: number }[] {
	const { sections } = result;
	return [
		{ bars: sections.aBars, start: 0 },
		{ bars: sections.aBars, start: sections.aBars + sections.bBars },
	];
}

// Fragmentation source shared with the composer: first notes fitting one
// bar, capped at four, falling back to the first three for long tunes.
function protagonistCellOffsets(result: CarolResult): number[] {
	const motif = CAROLS[result.selection.protagonist] as CarolMotif;
	const head = motifHead(motif, 4);
	if (head.offsets.length >= 2 && head.offsets.length <= 4) {
		return [...head.offsets];
	}
	return [...motif.offsets.slice(0, 3)];
}

function consecutiveIntervals(offsets: number[]): number[] {
	return offsets
		.slice(1)
		.map((offset, index) => offset - (offsets[index] as number));
}

function hasConsecutiveRun(haystack: number[], needle: number[]): boolean {
	if (needle.length === 0) {
		return true;
	}
	for (let start = 0; start + needle.length <= haystack.length; start += 1) {
		if (needle.every((note, index) => haystack[start + index] === note)) {
			return true;
		}
	}
	return false;
}

function onsetCount(
	result: CarolResult,
	fromBeat: number,
	toBeat: number,
): number {
	return result.events.filter(
		(event) => event.time >= fromBeat && event.time < toBeat,
	).length;
}

function checkCarol(result: CarolResult): void {
	const { beats, events, sections, tempo } = result;
	const range = carolBeatsRange();
	expect(beats % 4).toBe(0);
	expect(beats).toBeGreaterThanOrEqual(range.min);
	expect(beats).toBeLessThanOrEqual(range.max);
	expect(tempo).toBeGreaterThanOrEqual(CAROL_TEMPO_MIN);
	expect(tempo).toBeLessThanOrEqual(CAROL_TEMPO_MAX);
	expect(sections.aBars).toBeGreaterThanOrEqual(CAROL_A_BARS_MIN);
	expect(sections.aBars).toBeLessThanOrEqual(CAROL_A_BARS_MAX);
	expect(sections.bBars).toBeGreaterThanOrEqual(CAROL_B_BARS_MIN);
	expect(sections.bBars).toBeLessThanOrEqual(CAROL_B_BARS_MAX);
	const protagonistMotif = CAROLS[result.selection.protagonist] as CarolMotif;
	const totalBeats = protagonistMotif.beatsPerNote.reduce(
		(sum, beats) => sum + beats,
		0,
	);
	expect(sections.bBars * 4).toBeGreaterThanOrEqual(totalBeats);
	expect(sections.aPrimeBars).toBe(sections.aBars);
	expect(sections.tagBars).toBeGreaterThanOrEqual(CAROL_TAG_BARS_MIN);
	expect(sections.tagBars).toBeLessThanOrEqual(CAROL_TAG_BARS_MAX);
	expect(beats).toBe(
		(sections.aBars * 2 + sections.bBars + sections.tagBars) * 4,
	);

	const voices = new Set<string>();
	for (const event of events) {
		expect(event.time).toBeGreaterThanOrEqual(0);
		expect(event.time).toBeLessThan(beats);
		expect(event.velocity).toBeGreaterThan(0);
		expect(event.velocity).toBeLessThanOrEqual(1);
		if (event.kind === "tone") {
			voices.add(event.voice);
			expect(event.duration).toBeGreaterThan(0);
			expect(event.midi).toBeGreaterThanOrEqual(24);
			expect(event.midi).toBeLessThanOrEqual(96);
			if (event.midi >= 48) {
				const nearest = nearestSampleMidi(SAMPLE_MAPS.piano, event.midi);
				expect(Math.abs(nearest - event.midi)).toBeLessThanOrEqual(3);
			} else {
				expect(event.voice).toBe("bass");
			}
		}
	}
	expect([...voices].sort()).toEqual(["bass", "lead"]);

	const ordered = orderEventsByTime(events);
	expect(ordered).toHaveLength(events.length);
	for (const voice of ["bass", "lead"] as const) {
		const times = ordered.flatMap((event) =>
			event.kind === "tone" && event.voice === voice ? [event.time] : [],
		);
		for (let index = 1; index < times.length; index += 1) {
			expect(times[index] as number).toBeGreaterThan(
				times[index - 1] as number,
			);
		}
	}
	const seen = recordDispatch(events, 100, 0.5);
	expect(seen).toHaveLength(events.length);
	expectDispatchedInOrder(seen);
}

describe("carol composer", () => {
	test("generates a valid loop for many seeds", () => {
		for (const seed of SEEDS) {
			checkCarol(composeCarol(seed));
		}
	});

	test("is deterministic for the same seed and varied across seeds", () => {
		const first = composeCarol(12345);
		const second = composeCarol(12345);
		expect(second).toEqual(first);
		const keys = new Set<string>();
		const tempos = new Set<number>();
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeCarol(seed);
			keys.add(
				`${result.key.outerPc}->${result.key.middlePc}:${result.key.move}`,
			);
			tempos.add(result.tempo);
		}
		expect(keys.size).toBeGreaterThan(1);
		expect(tempos.size).toBeGreaterThan(1);
	});

	test("lays out outer, middle, varied reprise, and tag", () => {
		for (const seed of SEEDS.slice(0, 10)) {
			const sections: CarolResult["sections"] = composeCarol(seed).sections;
			expect(sections.bBars).toBeGreaterThanOrEqual(CAROL_B_BARS_MIN);
			expect(sections.bBars).toBeLessThanOrEqual(CAROL_B_BARS_MAX);
			expect(sections.aPrimeBars).toBe(sections.aBars);
		}
	});

	test("derives faster tempo from a dance protagonist than a lullaby", () => {
		const hejTempos: number[] = [];
		const lulajzeTempos: number[] = [];
		for (const seed of SEEDS) {
			hejTempos.push(
				composeCarol(seed, {
					contrast: "przybiezeli",
					protagonist: "hejWDzien",
					repriseTail: "lulajze",
				}).tempo,
			);
			lulajzeTempos.push(
				composeCarol(seed, {
					contrast: "hejWDzien",
					protagonist: "lulajze",
					repriseTail: "hejWDzien",
				}).tempo,
			);
		}
		const mean = (values: number[]) =>
			values.reduce((sum, v) => sum + v, 0) / values.length;
		expect(mean(hejTempos)).toBeGreaterThan(mean(lulajzeTempos));
	});

	test("states the full protagonist motif verbatim in order", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections } = result;
			const middleLeads = leadMidisIn(
				result,
				sections.aBars * 4,
				(sections.aBars + sections.bBars) * 4,
			);
			expect(
				hasConsecutiveRun(middleLeads, protagonistMotifMidis(result)),
			).toBe(true);
		}
	});

	test("quotes the protagonist tail across the reprise close", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections } = result;
			const tailStart = (sections.aBars * 2 + sections.bBars - 2) * 4;
			const tailEnd = (sections.aBars * 2 + sections.bBars) * 4;
			const tailLeads = leadMidisIn(result, tailStart, tailEnd);
			expect(hasConsecutiveRun(tailLeads, protagonistTailMidis(result))).toBe(
				true,
			);
		}
	});

	test("foreshadows the protagonist head mid-section", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const motif = CAROLS[result.selection.protagonist] as CarolMotif;
			const head = motifHead(motif, headBeatsFor(result.sections.aBars));
			const expected = transpose(head.offsets, result.tonics.outerLead);
			const quoteBar = Math.floor(result.sections.aBars / 2);
			const quoted = leadMidisIn(result, quoteBar * 4, quoteBar * 4 + 4);
			expect(hasConsecutiveRun(quoted, expected)).toBe(true);
		}
	});

	test("sings protagonist cells through every outer lead bar", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { archetype, sections } = result;
			const stepsPerBar =
				archetype === "stormFrame" ? 16 : archetype === "danceFrame" ? 8 : 4;
			const stride = stepsPerBar / 4;
			const cell = protagonistCellOffsets(result);
			const structural = [0, 1, 2, 3].map(
				(index) => cell[index % cell.length] as number,
			);
			const exposition = consecutiveIntervals(structural);
			const answer = exposition.map((interval) =>
				interval === 0 ? 0 : -interval,
			);
			const quoteBar = Math.floor(sections.aBars / 2);
			for (let bar = 0; bar < sections.aBars; bar += 1) {
				if (bar === quoteBar) {
					continue;
				}
				const midis = leadMidisIn(result, bar * 4, bar * 4 + 4);
				expect(midis).toHaveLength(stepsPerBar);
				expect(
					consecutiveIntervals(
						midis.filter((_, index) => index % stride === 0),
					),
				).toEqual(exposition);
			}
			for (let bar = 0; bar < sections.aBars - 2; bar += 1) {
				const start = (sections.aBars + sections.bBars + bar) * 4;
				const midis = leadMidisIn(result, start, start + 4);
				expect(midis).toHaveLength(stepsPerBar);
				expect(
					consecutiveIntervals(
						midis.filter((_, index) => index % stride === 0),
					),
				).toEqual(answer);
			}
		}
	});

	test("grounds the outer bass in the protagonist harmony", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const cell = protagonistCellOffsets(result);
			for (const section of outerSectionsOf(result)) {
				for (let bar = 0; bar < section.bars; bar += 1) {
					const from = (section.start + bar) * 4;
					const bass = bassMidisIn(result, from, from + 4);
					expect(bass.length).toBeGreaterThan(0);
					// Every bar opens on its root, so the first note is the bar
					// reference for the allowed pitch classes below.
					const barRoot = bass[0] as number;
					const allowed = new Set([
						pc(barRoot),
						pc(barRoot + 7),
						...cell.map((offset) => pc(barRoot + offset)),
					]);
					for (const midi of bass) {
						expect(allowed.has(pc(midi))).toBe(true);
					}
				}
			}
		}
	});

	test("churns semitones only from a semitone cell", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const cell = protagonistCellOffsets(result);
			const cellHasSemitone = cell.slice(1).some((offset, index) => {
				const step = Math.abs(offset - (cell[index] as number)) % 12;
				return step === 1 || step === 11;
			});
			if (cellHasSemitone) {
				continue;
			}
			for (const section of outerSectionsOf(result)) {
				for (let bar = 0; bar < section.bars; bar += 1) {
					const from = (section.start + bar) * 4;
					const bass = bassMidisIn(result, from, from + 4);
					for (let index = 1; index < bass.length; index += 1) {
						const step =
							Math.abs((bass[index] as number) - (bass[index - 1] as number)) %
							12;
						expect(step === 1 || step === 11).toBe(false);
					}
				}
			}
		}
	});

	test("turns the fioritura diatonic into the breath bar", () => {
		const major = new Set([0, 2, 4, 5, 7, 9, 11]);
		const minor = new Set([0, 2, 3, 5, 7, 8, 10, 11]);
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const motif = CAROLS[result.selection.protagonist] as CarolMotif;
			const { sections, tonics } = result;
			const gapStart = sections.aBars * 4;
			const breathStart = gapStart + sections.bBars * 4 - 4;
			// Only the turn uses 0.2-beat lead notes before the breath bar;
			// motif notes are longer and outer runs live outside the gap.
			const turnMidis = result.events
				.flatMap((event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.time >= gapStart &&
					event.time < breathStart &&
					event.duration === 0.2
						? [{ midi: event.midi, time: event.time }]
						: [],
				)
				.sort((a, b) => a.time - b.time)
				.map((entry) => entry.midi);
			expect([0, 3].includes(turnMidis.length)).toBe(true);
			const scale = motif.mode === "minor" ? minor : major;
			for (const midi of turnMidis) {
				expect(scale.has(pc(midi - tonics.middleLead))).toBe(true);
			}
			if (turnMidis.length === 3) {
				expect(turnMidis[2]).toBe(tonics.middleLead);
			}
		}
	});

	test("outer density follows the sampled archetype", () => {
		const ratiosByArchetype = new Map<string, number[]>();
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections } = result;
			const outer = onsetCount(result, 0, sections.aBars * 4);
			const lyrical = onsetCount(
				result,
				sections.aBars * 4,
				(sections.aBars + sections.bBars) * 4,
			);
			const ratio = outer / sections.aBars / (lyrical / sections.bBars);
			const list = ratiosByArchetype.get(result.archetype) ?? [];
			list.push(ratio);
			ratiosByArchetype.set(result.archetype, list);
		}
		expect(ratiosByArchetype.has("stormFrame")).toBe(true);
		expect(ratiosByArchetype.has("danceFrame")).toBe(true);
		expect(ratiosByArchetype.has("cradleFrame")).toBe(true);
		const mean = (values: number[]) =>
			values.reduce((sum, v) => sum + v, 0) / values.length;
		const storm = mean(ratiosByArchetype.get("stormFrame") as number[]);
		const dance = mean(ratiosByArchetype.get("danceFrame") as number[]);
		const cradle = mean(ratiosByArchetype.get("cradleFrame") as number[]);
		expect(storm).toBeGreaterThan(dance);
		expect(dance).toBeGreaterThan(cradle);
		expect(storm).toBeGreaterThanOrEqual(2);
	});

	test("closes the loop on the opening tonic", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const firstBass = [...result.events]
				.filter((event) => event.kind === "tone" && event.voice === "bass")
				.sort((a, b) => a.time - b.time)[0];
			const lastLead = [...result.events]
				.filter((event) => event.kind === "tone" && event.voice === "lead")
				.sort((a, b) => a.time - b.time)
				.at(-1);
			expect(firstBass?.kind === "tone" ? pc(firstBass.midi) : null).toBe(
				lastLead?.kind === "tone" ? pc(lastLead.midi) : -1,
			);
		}
	});

	test("steps the tag close onto the tonic octave", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections, tonics } = result;
			const tagStart = (sections.aBars * 2 + sections.bBars) * 4;
			const leads = leadMidisIn(
				result,
				tagStart,
				tagStart + sections.tagBars * 4,
			);
			expect(leads).toHaveLength(sections.tagBars);
			expect(leads.at(-1)).toBe(tonics.outerLead + 12);
			const character = carolCharacter(
				CAROLS[result.selection.protagonist] as CarolMotif,
			);
			expect(leads.at(-2)).toBe(
				tonics.outerLead + (character.calm > 0.6 ? 9 : 7),
			);
		}
	});

	test("keeps the middle lead above the middle bass", () => {
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeCarol(seed);
			const { sections } = result;
			const middleStart = sections.aBars * 4;
			const middleEnd = middleStart + sections.bBars * 4;
			const bass = result.events.flatMap((event) =>
				event.kind === "tone" &&
				event.voice === "bass" &&
				event.time >= middleStart &&
				event.time < middleEnd
					? [event.velocity]
					: [],
			);
			const lead = result.events.flatMap((event) =>
				event.kind === "tone" &&
				event.voice === "lead" &&
				event.time >= middleStart &&
				event.time < middleEnd
					? [event.velocity]
					: [],
			);
			expect(Math.min(...lead)).toBeGreaterThan(Math.max(...bass));
		}
	});

	test("compositionForGenre returns a fresh carol each call", () => {
		const first = compositionForGenre("carol");
		const second = compositionForGenre("carol");
		expect(first.beats % 4).toBe(0);
		expect(second.beats % 4).toBe(0);
		expect(
			first.beats !== second.beats ||
				first.tempo !== second.tempo ||
				first.events.length !== second.events.length,
		).toBe(true);
	});
});
