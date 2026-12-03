import { describe, expect, test } from "vitest";
import { compositionForGenre } from "../compositions";
import { expectDispatchedInOrder, recordDispatch } from "../fakeTone";
import { nearestSampleMidi, SAMPLE_MAPS } from "../samples";
import { composeNocturne, type NocturneResult, rubatoOffset } from "./compose";
import {
	leadingMelody,
	NOCTURNE_A_BARS_MAX,
	NOCTURNE_A_BARS_MIN,
	NOCTURNE_B_BARS,
	NOCTURNE_TAG_BARS_MAX,
	NOCTURNE_TAG_BARS_MIN,
	NOCTURNE_TEMPO_MAX,
	NOCTURNE_TEMPO_MIN,
	nocturneBeatsRange,
	tonicMelody,
} from "./theory";

const SEEDS = Array.from({ length: 50 }, (_, index) => index + 1);

function diatonicPcs(tonicPc: number, mode: "major" | "minor"): Set<number> {
	const steps =
		mode === "major" ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11];
	return new Set(steps.map((step) => (tonicPc + step) % 12));
}

function pc(midi: number): number {
	return ((midi % 12) + 12) % 12;
}

function structuralLeads(
	result: NocturneResult,
): { bar: number; midi: number }[] {
	const { events, progression } = result;
	const total = progression.length;
	const found: { bar: number; midi: number }[] = [];
	for (let bar = 0; bar < total; bar += 1) {
		const expected = bar * 4 + rubatoOffset(bar, total);
		let best: { midi: number; time: number } | null = null;
		for (const event of events) {
			if (event.kind !== "tone" || event.voice !== "lead") {
				continue;
			}
			if (Math.abs(event.time - expected) > 0.001) {
				continue;
			}
			if (best === null || event.time < best.time) {
				best = { midi: event.midi, time: event.time };
			}
		}
		if (best === null) {
			throw new Error(`Missing structural lead in bar ${String(bar)}`);
		}
		found.push({ bar, midi: best.midi });
	}
	return found;
}

function countSectionLeads(
	result: NocturneResult,
	start: number,
	length: number,
	shortOnly: boolean,
): number {
	return result.events.filter(
		(event) =>
			event.kind === "tone" &&
			event.voice === "lead" &&
			(!shortOnly || event.duration < 0.3) &&
			event.time >= start * 4 - 0.2 &&
			event.time < (start + length) * 4,
	).length;
}

function checkNocturne(result: NocturneResult): void {
	const { beats, events, key, progression, sections, tempo } = result;
	const range = nocturneBeatsRange();
	expect(beats % 4).toBe(0);
	expect(beats).toBeGreaterThanOrEqual(range.min);
	expect(beats).toBeLessThanOrEqual(range.max);
	expect(tempo).toBeGreaterThanOrEqual(NOCTURNE_TEMPO_MIN);
	expect(tempo).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX);
	expect(sections.aBars).toBeGreaterThanOrEqual(NOCTURNE_A_BARS_MIN);
	expect(sections.aBars).toBeLessThanOrEqual(NOCTURNE_A_BARS_MAX);
	expect(sections.bBars).toBe(NOCTURNE_B_BARS);
	expect(sections.aPrimeBars).toBe(sections.aBars);
	expect(sections.tagBars).toBeGreaterThanOrEqual(NOCTURNE_TAG_BARS_MIN);
	expect(sections.tagBars).toBeLessThanOrEqual(NOCTURNE_TAG_BARS_MAX);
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
			}
		}
	}

	const bassByTime = events
		.filter((event) => event.kind === "tone" && event.voice === "bass")
		.sort((a, b) => a.time - b.time);
	for (let index = 1; index < bassByTime.length; index += 1) {
		const previous = bassByTime[index - 1];
		const current = bassByTime[index];
		if (previous?.kind === "tone" && current?.kind === "tone") {
			expect(current.time > previous.time).toBe(true);
		}
	}
	const seen = recordDispatch(events, 100, 0.5);
	expect(seen).toHaveLength(events.length);
	expectDispatchedInOrder(seen);

	const diatonic = diatonicPcs(key.tonicPc, key.mode);
	const downbeats: typeof bassByTime = [];
	for (let bar = 0; bar < beats / 4; bar += 1) {
		const slice = bassByTime.filter(
			(event) => event.time >= bar * 4 - 0.2 && event.time < bar * 4 + 0.5,
		);
		expect(slice.length).toBeGreaterThan(0);
		const first = slice[0];
		if (first?.kind === "tone") {
			downbeats.push(first);
			expect(diatonic.has(pc(first.midi))).toBe(true);
		}
	}
	expect(downbeats.length).toBe(beats / 4);

	const structural = structuralLeads(result);
	expect(structural.length).toBe(beats / 4);
	for (const { bar, midi } of structural) {
		const chord = progression[bar];
		expect(chord).toBeDefined();
		expect(chord?.triadPcs).toContain(pc(midi));
	}
	const leads = events.filter(
		(event) => event.kind === "tone" && event.voice === "lead",
	);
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
	const firstStructural = structural[0];
	const lastStructural = structural[structural.length - 1];
	const penultimateStructural = structural[structural.length - 2];
	expect(firstStructural).toBeDefined();
	expect(lastStructural).toBeDefined();
	expect(penultimateStructural).toBeDefined();
	if (
		firstStructural !== undefined &&
		lastStructural !== undefined &&
		penultimateStructural !== undefined
	) {
		expect(pc(firstStructural.midi)).toBe(key.tonicPc);
		expect(pc(lastStructural.midi)).toBe(key.tonicPc);
		expect(pc(penultimateStructural.midi)).toBe((key.tonicPc + 11) % 12);
	}

	const bassNotes = events.filter(
		(event) => event.kind === "tone" && event.voice === "bass",
	);
	const leadTones = events.filter(
		(event) => event.kind === "tone" && event.voice === "lead",
	);
	const bassVelocities = bassNotes.map((event) =>
		event.kind === "tone" ? event.velocity : 0,
	);
	const leadVelocities = leadTones.map((event) =>
		event.kind === "tone" ? event.velocity : 0,
	);
	const bassMidis = bassNotes.map((event) =>
		event.kind === "tone" ? event.midi : 0,
	);
	const leadMidis = leadTones.map((event) =>
		event.kind === "tone" ? event.midi : 0,
	);
	expect(Math.min(...leadMidis) > Math.max(...bassMidis)).toBe(true);
	expect(Math.min(...leadVelocities) > Math.max(...bassVelocities)).toBe(true);

	for (const event of leads) {
		if (event.kind !== "tone" || event.duration >= 0.3) {
			continue;
		}
		expect(Math.floor(event.time)).toBe(
			Math.floor(event.time + event.duration),
		);
	}
}

describe("nocturne composer", () => {
	test("generates a valid loop for many seeds", () => {
		for (const seed of SEEDS) {
			checkNocturne(composeNocturne(seed));
		}
	});

	test("is deterministic for the same seed and varied across seeds", () => {
		const first = composeNocturne(12345);
		const second = composeNocturne(12345);
		expect(second).toEqual(first);
		const keys = new Set<string>();
		const tempos = new Set<number>();
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeNocturne(seed);
			keys.add(result.key.name);
			tempos.add(result.tempo);
		}
		expect(keys.size).toBeGreaterThan(1);
		expect(tempos.size).toBeGreaterThan(1);
	});

	test("lays out ABA' with half then authentic cadences", () => {
		for (const seed of SEEDS.slice(0, 10)) {
			const { key, progression, sections } = composeNocturne(seed);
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

	test("reprise keeps the tune and adds ornament density", () => {
		for (const seed of SEEDS.slice(0, 20)) {
			const result = composeNocturne(seed);
			const { sections } = result;
			const structural = structuralLeads(result);
			const aStructural = structural
				.slice(0, sections.aBars)
				.map((entry) => entry.midi);
			const aPrimeStart = sections.aBars + sections.bBars;
			const aPrimeStructural = structural
				.slice(aPrimeStart, aPrimeStart + sections.aBars)
				.map((entry) => entry.midi);
			expect(aPrimeStructural).toEqual(aStructural);
			const aCount = countSectionLeads(result, 0, sections.aBars, false);
			const aPrimeCount = countSectionLeads(
				result,
				aPrimeStart,
				sections.aBars,
				false,
			);
			expect(aPrimeCount > aCount).toBe(true);
		}
	});

	test("skeleton sections carry sparse decoration below reprise density", () => {
		let aShort = 0;
		let bShort = 0;
		let aPrimeShort = 0;
		for (const seed of SEEDS) {
			const result = composeNocturne(seed);
			const { sections } = result;
			const aPrimeStart = sections.aBars + sections.bBars;
			aShort += countSectionLeads(result, 0, sections.aBars, true);
			bShort += countSectionLeads(result, sections.aBars, sections.bBars, true);
			aPrimeShort += countSectionLeads(
				result,
				aPrimeStart,
				sections.aBars,
				true,
			);
		}
		expect(aShort).toBeGreaterThan(0);
		expect(bShort).toBeGreaterThan(0);
		expect(aPrimeShort).toBeGreaterThan(aShort);
		expect(aPrimeShort).toBeGreaterThan(bShort);
	});

	test("reprise varies ornament shapes with capped density", () => {
		const signatures = new Set<string>();
		let longRunSeeds = 0;
		for (const seed of SEEDS) {
			const result = composeNocturne(seed);
			const { events, sections } = result;
			const aPrimeStart = sections.aBars + sections.bBars;
			const shorts = events.filter(
				(event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.duration < 0.3,
			);
			const inBar = (bar: number, from: number, to: number): number =>
				shorts.filter(
					(event) =>
						event.kind === "tone" &&
						event.time >= bar * 4 + from &&
						event.time < bar * 4 + to,
				).length;
			let seedHasLongRun = false;
			for (
				let bar = aPrimeStart;
				bar < aPrimeStart + sections.aBars;
				bar += 1
			) {
				const opening = inBar(bar, -0.2, 1);
				const beatThree = inBar(bar, 1.8, 3);
				const preDownbeat = inBar(bar, 3.5, 4);
				if (opening + beatThree + preDownbeat > 0) {
					signatures.add(`${opening}/${beatThree}/${preDownbeat}`);
				}
				if (beatThree >= 6) {
					seedHasLongRun = true;
				}
			}
			if (seedHasLongRun) {
				longRunSeeds += 1;
			}
			for (let beat = 0; beat < result.beats; beat += 1) {
				const count = shorts.filter(
					(event) =>
						event.kind === "tone" &&
						event.time >= beat &&
						event.time < beat + 1,
				).length;
				expect(count).toBeLessThanOrEqual(12);
			}
		}
		expect(signatures.size).toBeGreaterThanOrEqual(4);
		expect(longRunSeeds / SEEDS.length).toBeGreaterThanOrEqual(0.3);
	});

	test("tag closes with a cadenza flourish into the final tonic", () => {
		for (const seed of SEEDS) {
			const result = composeNocturne(seed);
			const { events, key, sections } = result;
			const total = result.progression.length;
			const tagDominant = total - 2;
			const tagEnd = total - 1;
			const tagStart = total - sections.tagBars;
			const leads = events.filter(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const tagLeads = leads.filter(
				(event) =>
					event.kind === "tone" &&
					event.time >= tagStart * 4 - 0.2 &&
					event.time < total * 4,
			);
			// Structural downbeats only: the flourish adds runs on top.
			expect(tagLeads.length).toBeGreaterThan(sections.tagBars);
			const flourish = leads.filter(
				(event) =>
					event.kind === "tone" &&
					event.duration < 0.3 &&
					event.time >= tagDominant * 4 + 1.8 &&
					event.time < tagEnd * 4,
			);
			expect(flourish.length).toBeGreaterThanOrEqual(4);
			const last = [...flourish].sort((a, b) => a.time - b.time)[
				flourish.length - 1
			];
			expect(last?.kind === "tone" ? last.midi : null).toBe(leadingMelody(key));
			const structural = structuralLeads(result);
			expect(structural[tagDominant]?.midi).toBe(leadingMelody(key));
			expect(structural[tagEnd]?.midi).toBe(tonicMelody(key));
			const maxTime = Math.max(...events.map((event) => event.time));
			expect(maxTime).toBeLessThan(result.beats);
		}
	});

	test("compositionForGenre returns a fresh nocturne each call", () => {
		const first = compositionForGenre("nocturne");
		const second = compositionForGenre("nocturne");
		expect(first.beats % 4).toBe(0);
		expect(second.beats % 4).toBe(0);
		expect(
			first.beats !== second.beats ||
				first.tempo !== second.tempo ||
				first.events.length !== second.events.length ||
				first.events.some(
					(event, index) => event.time !== second.events[index]?.time,
				),
		).toBe(true);
	});

	test("hands sit in idiom ranges with per-piece lift variance", () => {
		const gaps = SEEDS.slice(0, 20).map((seed) => {
			const { events } = composeNocturne(seed);
			const bass = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "bass" ? [event.velocity] : [],
			);
			const lead = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead" ? [event.velocity] : [],
			);
			// One piano sampler: hands separate by velocity only.
			expect(Math.min(...bass)).toBeGreaterThanOrEqual(0.23);
			expect(Math.max(...bass)).toBeLessThanOrEqual(0.4);
			expect(Math.min(...lead)).toBeGreaterThanOrEqual(0.48);
			expect(Math.max(...lead)).toBeLessThanOrEqual(0.77);
			expect(Math.min(...lead)).toBeGreaterThan(Math.max(...bass));
			const avg = (values: number[]): number =>
				values.reduce((sum, value) => sum + value, 0) / values.length;
			// Downbeat vs inner vs cantabile targets (0.36 / 0.26-0.28 / 0.60-0.64):
			// average bass sits under average lead by several dB.
			const gap = 20 * Math.log10(avg(bass) / avg(lead));
			expect(gap).toBeGreaterThanOrEqual(-8.5);
			expect(gap).toBeLessThanOrEqual(-3);
			return gap;
		});
		expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.2);
	});
});

describe("nocturne tempo arch", () => {
	test.each([1, 2, 3, 4, 5, 6, 7, 8])(
		"seed %i pushes mid-phrase and eases the closing tag",
		(seed) => {
			const result = composeNocturne(seed);
			const { sections, tempo, tempoMap } = result;
			expect(tempoMap).toBeDefined();
			expect(tempoMap).toHaveLength(5);
			const map = tempoMap ?? [];
			for (let index = 1; index < map.length; index += 1) {
				expect(map[index]?.beat).toBeGreaterThan(map[index - 1]?.beat ?? 0);
			}
			expect(map[0]?.beat).toBe(0);
			expect(map[0]?.tempo).toBe(tempo);
			const totalBars =
				sections.aBars +
				sections.bBars +
				sections.aPrimeBars +
				sections.tagBars;
			// End of A pushed +2–5% over nominal.
			expect(map[1]?.beat).toBe(sections.aBars * 4);
			expect((map[1]?.tempo ?? 0) / tempo).toBeGreaterThanOrEqual(1.02);
			expect((map[1]?.tempo ?? 0) / tempo).toBeLessThanOrEqual(1.05 + 1e-9);
			// End of B pushed +1–3%: contrast without matching A.
			expect(map[2]?.beat).toBe((sections.aBars + sections.bBars) * 4);
			expect((map[2]?.tempo ?? 0) / tempo).toBeGreaterThanOrEqual(1.01);
			expect((map[2]?.tempo ?? 0) / tempo).toBeLessThanOrEqual(1.03 + 1e-9);
			// Peaks stay within the cap.
			expect(map[1]?.tempo).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX + 4);
			expect(map[2]?.tempo).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX + 4);
			// Tag opens back at nominal.
			expect(map[3]?.beat).toBe((totalBars - sections.tagBars) * 4);
			expect(map[3]?.tempo).toBe(tempo);
			// Final tag downbeat beaten below nominal with a 38 BPM floor.
			const last = map[map.length - 1];
			expect(last?.beat).toBe((totalBars - 1) * 4);
			expect(last?.tempo).toBeLessThan(tempo);
			expect(last?.tempo).toBeGreaterThanOrEqual(38);
			expect((last?.tempo ?? 0) / tempo).toBeLessThanOrEqual(0.8 + 1e-9);
			expect(tempo).toBeGreaterThanOrEqual(NOCTURNE_TEMPO_MIN);
			expect(tempo).toBeLessThanOrEqual(NOCTURNE_TEMPO_MAX);
		},
	);

	test("is deterministic per seed and varies the arch across seeds", () => {
		expect(composeNocturne(11).tempoMap).toEqual(composeNocturne(11).tempoMap);
		const maps = new Set(
			[1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
				JSON.stringify(composeNocturne(seed).tempoMap),
			),
		);
		expect(maps.size).toBeGreaterThan(1);
	});
});
