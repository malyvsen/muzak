import { describe, expect, test } from "vitest";
import { compositionForGenre } from "./compositions";
import { expectDispatchedInOrder, recordDispatch } from "./fakeTone";
import {
	composeNocturne,
	createSeededRandom,
	type NocturneResult,
} from "./nocturne";
import { nearestSampleMidi, SAMPLE_MAPS } from "./samples";

const SEEDS = Array.from({ length: 50 }, (_, index) => index + 1);

function diatonicPcs(tonicPc: number, mode: "major" | "minor"): Set<number> {
	const steps =
		mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
	return new Set(steps.map((step) => (tonicPc + step) % 12));
}

function pc(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function checkNocturne(result: NocturneResult): void {
	const { beats, events, key, progression, sections, tempo } = result;
	expect(beats % 4).toBe(0);
	expect(beats).toBeGreaterThanOrEqual(104);
	expect(beats).toBeLessThanOrEqual(144);
	expect(tempo).toBeGreaterThanOrEqual(50);
	expect(tempo).toBeLessThanOrEqual(64);
	expect(sections.aBars).toBeGreaterThanOrEqual(8);
	expect(sections.aBars).toBeLessThanOrEqual(12);
	expect(sections.bBars).toBe(8);
	expect(sections.aPrimeBars).toBe(sections.aBars);
	expect(sections.tagBars).toBeGreaterThanOrEqual(2);
	expect(sections.tagBars).toBeLessThanOrEqual(4);
	expect(progression).toHaveLength(beats / 4);

	for (const event of events) {
		expect(event.time).toBeGreaterThanOrEqual(0);
		expect(event.time).toBeLessThan(beats);
		expect(event.velocity).toBeGreaterThan(0);
		expect(event.velocity).toBeLessThanOrEqual(1);
		if (event.kind === "tone") {
			expect(event.duration).toBeGreaterThan(0);
			expect(event.midi).toBeGreaterThanOrEqual(24);
			expect(event.midi).toBeLessThanOrEqual(96);
			if (event.midi >= 48) {
				const nearest = nearestSampleMidi(SAMPLE_MAPS.piano, event.midi);
				expect(Math.abs(nearest - event.midi)).toBeLessThanOrEqual(3);
			} else {
				expect(event.voice).toBe("bass");
				expect(Number.isInteger(event.time)).toBe(true);
				expect(event.time % 4).toBe(0);
			}
		}
	}

	const bassTimes = events
		.filter((event) => event.kind === "tone" && event.voice === "bass")
		.map((event) => event.time)
		.sort((a, b) => a - b);
	for (let index = 1; index < bassTimes.length; index += 1) {
		expect(
			(bassTimes[index] as number) > (bassTimes[index - 1] as number),
		).toBe(true);
	}
	const seen = recordDispatch(events, 100, 0.5);
	expect(seen).toHaveLength(events.length);
	expectDispatchedInOrder(seen);

	const diatonic = diatonicPcs(key.tonicPc, key.mode);
	const downbeats = events.filter(
		(event) =>
			event.kind === "tone" &&
			event.voice === "bass" &&
			Number.isInteger(event.time) &&
			event.time % 4 === 0,
	);
	expect(downbeats.length).toBe(beats / 4);
	for (const event of downbeats) {
		if (event.kind !== "tone") {
			continue;
		}
		expect(diatonic.has(pc(event.midi))).toBe(true);
	}

	const leads = events
		.filter((event) => event.kind === "tone" && event.voice === "lead")
		.sort((a, b) => a.time - b.time);
	expect(leads.length).toBe(beats / 4);
	for (const [bar, event] of leads.entries()) {
		if (event.kind !== "tone") {
			continue;
		}
		const chord = progression[bar];
		expect(chord).toBeDefined();
		expect(chord?.triadPcs).toContain(pc(event.midi));
		expect(event.time).toBe(bar * 4);
	}
	const diatonicLeads = leads.filter(
		(event) => event.kind === "tone" && diatonic.has(pc(event.midi)),
	);
	expect(diatonicLeads.length / leads.length).toBeGreaterThanOrEqual(0.7);

	const first = progression[0];
	const last = progression[progression.length - 1];
	const penultimate = progression[progression.length - 2];
	expect(first?.bassPc).toBe(key.tonicPc);
	expect(last?.bassPc).toBe(key.tonicPc);
	expect(penultimate?.bassPc).toBe((key.tonicPc + 7) % 12);
	expect(last?.degree === "I" || last?.degree === "i").toBe(true);
	expect(penultimate?.degree).toBe("V");
	const firstLead = leads[0];
	const lastLead = leads[leads.length - 1];
	const penultimateLead = leads[leads.length - 2];
	if (
		firstLead?.kind === "tone" &&
		lastLead?.kind === "tone" &&
		penultimateLead?.kind === "tone"
	) {
		expect(pc(firstLead.midi)).toBe(key.tonicPc);
		expect(pc(lastLead.midi)).toBe(key.tonicPc);
		expect(pc(penultimateLead.midi)).toBe((key.tonicPc + 11) % 12);
	} else {
		throw new Error("Missing lead notes for cadence check");
	}
}

describe("nocturne composer", () => {
	test("generates a valid loop for many seeds", () => {
		for (const seed of SEEDS) {
			checkNocturne(composeNocturne(createSeededRandom(seed)));
		}
	});

	test("is deterministic for the same seed and varied across seeds", () => {
		const first = composeNocturne(createSeededRandom(12345));
		const second = composeNocturne(createSeededRandom(12345));
		expect(second).toEqual(first);
		const keys = new Set<string>();
		const tempos = new Set<number>();
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeNocturne(createSeededRandom(seed));
			keys.add(result.key.name);
			tempos.add(result.tempo);
		}
		expect(keys.size).toBeGreaterThan(1);
		expect(tempos.size).toBeGreaterThan(1);
	});

	test("lays out ABA' with half then authentic cadences", () => {
		for (const seed of SEEDS.slice(0, 10)) {
			const { key, progression, sections } = composeNocturne(
				createSeededRandom(seed),
			);
			const antecedentLength = Math.ceil(sections.aBars / 2);
			const aAntecedentEnd = progression[antecedentLength - 1];
			const aEnd = progression[sections.aBars - 1];
			expect(aAntecedentEnd?.degree).toBe("V");
			expect(aEnd?.degree === "I" || aEnd?.degree === "i").toBe(true);
			const bStart = sections.aBars;
			const bEnd = progression[bStart + sections.bBars - 1];
			expect(bEnd?.degree).toBe("V");
			const aPrime = progression.slice(
				bStart + sections.bBars,
				bStart + sections.bBars + sections.aBars,
			);
			const aSection = progression.slice(0, sections.aBars);
			expect(aPrime.map((chord) => chord.degree)).toEqual(
				aSection.map((chord) => chord.degree),
			);
			const bDegrees = progression
				.slice(bStart, bStart + sections.bBars)
				.map((chord) => chord.degree);
			const hasSecondary =
				bDegrees.includes("V/V") ||
				bDegrees.includes("V/vi") ||
				bDegrees.includes("V/III");
			expect(hasSecondary).toBe(true);
			expect(key.tonicPc).toBeGreaterThanOrEqual(0);
		}
	});

	test("compositionForGenre returns a fresh nocturne each call", () => {
		const first = compositionForGenre("nocturne");
		const second = compositionForGenre("nocturne");
		expect(first.beats % 4).toBe(0);
		expect(second.beats % 4).toBe(0);
		// Fresh RNG draws rarely collide exactly across all events.
		expect(
			first.beats !== second.beats ||
				first.tempo !== second.tempo ||
				first.events.length !== second.events.length ||
				first.events.some(
					(event, index) => event.time !== second.events[index]?.time,
				),
		).toBe(true);
	});
});
