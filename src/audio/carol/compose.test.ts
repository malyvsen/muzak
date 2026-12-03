import { describe, expect, test } from "vitest";
import { compositionForGenre, orderEventsByTime } from "../compositions";
import { expectDispatchedInOrder, recordDispatch } from "../fakeTone";
import { nearestSampleMidi, SAMPLE_MAPS } from "../samples";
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
	motifTail,
	resolveMotif,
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

function trioMotifMidis(result: CarolResult): number[] {
	return transpose(
		(CAROLS[result.selection.protagonist] as CarolMotif).offsets,
		result.tonics.trioLead,
	);
}

// Either Podhale dialect variant quotes the same carol tail, sized by aBars.
function tailBeatsFor(result: CarolResult): number {
	return 4 + Math.round(((result.sections.aBars - 6) * 4) / 6);
}

function tailQuoteCandidates(result: CarolResult): number[][] {
	const base = CAROLS[result.selection.repriseTail] as CarolMotif;
	return [false, true].map((sharp) => {
		const tail = motifTail(resolveMotif(base.id, sharp), tailBeatsFor(result));
		return transpose(tail.offsets, result.tonics.stormLead);
	});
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

	test("lays out storm, carol, varied reprise, and tag", () => {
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

	test("states the full Trio motif verbatim in order", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections } = result;
			const trioLeads = leadMidisIn(
				result,
				sections.aBars * 4,
				(sections.aBars + sections.bBars) * 4,
			);
			expect(hasConsecutiveRun(trioLeads, trioMotifMidis(result))).toBe(true);
		}
	});

	test("quotes a carol tail across the reprise close", () => {
		for (const seed of SEEDS) {
			const result = composeCarol(seed);
			const { sections } = result;
			const tailStart = (sections.aBars * 2 + sections.bBars - 2) * 4;
			const tailEnd = (sections.aBars * 2 + sections.bBars) * 4;
			const tailLeads = leadMidisIn(result, tailStart, tailEnd);
			expect(
				tailQuoteCandidates(result).some((candidate) =>
					hasConsecutiveRun(tailLeads, candidate),
				),
			).toBe(true);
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

	test("keeps the cantabile above the rocking bass in the Trio", () => {
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeCarol(seed);
			const { sections } = result;
			const trioStart = sections.aBars * 4;
			const trioEnd = trioStart + sections.bBars * 4;
			const bass = result.events.flatMap((event) =>
				event.kind === "tone" &&
				event.voice === "bass" &&
				event.time >= trioStart &&
				event.time < trioEnd
					? [event.velocity]
					: [],
			);
			const lead = result.events.flatMap((event) =>
				event.kind === "tone" &&
				event.voice === "lead" &&
				event.time >= trioStart &&
				event.time < trioEnd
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
