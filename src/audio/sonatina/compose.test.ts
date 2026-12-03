import { describe, expect, test } from "vitest";
import {
	composeSonatina,
	SONATINA_EXPOSITION_BARS,
	sonatinaBeatsRange,
} from "./compose";

describe("composeSonatina", () => {
	test("is deterministic per seed and varies across seeds", () => {
		expect(composeSonatina(3)).toEqual(composeSonatina(3));
		const pieces = new Set(
			[0, 1, 2, 3, 4, 5, 6, 7].map((seed) =>
				JSON.stringify(composeSonatina(seed).events),
			),
		);
		expect(pieces.size).toBeGreaterThan(1);
	});

	test("varies length within the form's bar math", () => {
		const range = sonatinaBeatsRange();
		expect(range).toEqual({ max: 240, min: 216 });
		const beats = new Set<number>();
		for (let seed = 0; seed < 32; seed += 1) {
			const { beats: pieceBeats } = composeSonatina(seed);
			expect(pieceBeats).toBeGreaterThanOrEqual(range.min);
			expect(pieceBeats).toBeLessThanOrEqual(range.max);
			expect(pieceBeats % 4).toBe(0);
			beats.add(pieceBeats);
		}
		expect(beats.size).toBeGreaterThan(1);
	});

	test("exposition stays fixed while development/coda vary the total", () => {
		expect(SONATINA_EXPOSITION_BARS).toBe(22);
		const totals = new Set<number>();
		for (let seed = 0; seed < 32; seed += 1) {
			const { beats } = composeSonatina(seed);
			totals.add(beats / 4 - SONATINA_EXPOSITION_BARS);
		}
		expect(totals.size).toBeGreaterThan(1);
	});

	test("closes with a solo tonic hold followed only by rest", () => {
		for (let seed = 0; seed < 12; seed += 1) {
			const { beats, events } = composeSonatina(seed);
			expect(events.filter((event) => event.time >= beats - 4)).toHaveLength(0);
			const lead = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead"
					? [{ duration: event.duration, midi: event.midi, time: event.time }]
					: [],
			);
			const holds = lead.filter((note) => note.time >= beats - 8);
			expect(holds).toHaveLength(1);
			expect(holds[0]?.duration).toBeGreaterThanOrEqual(3);
			const bass = events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const lastBass = Math.max(...bass.map((event) => event.time));
			expect(lastBass).toBeLessThan(holds[0]?.time as number);
		}
	});
});

describe("sonatina phrasing", () => {
	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i keeps dynamics in musical bounds",
		(seed) => {
			const { events } = composeSonatina(seed);
			for (const event of events) {
				if (event.kind !== "tone") {
					continue;
				}
				if (event.voice === "lead") {
					expect(event.velocity).toBeGreaterThanOrEqual(0.5);
					expect(event.velocity).toBeLessThanOrEqual(0.8);
					expect(event.duration).toBeGreaterThanOrEqual(0.9);
					expect(event.duration).toBeLessThanOrEqual(4);
				} else {
					expect(event.velocity).toBeGreaterThanOrEqual(0.35);
					expect(event.velocity).toBeLessThanOrEqual(0.65);
					expect(event.duration).toBeLessThanOrEqual(0.4);
				}
			}
		},
	);

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i peaks cadence arrivals above their neighbors",
		(seed) => {
			const { events } = composeSonatina(seed);
			const lead = events
				.flatMap((event) =>
					event.kind === "tone" && event.voice === "lead"
						? [
								{
									duration: event.duration,
									time: event.time,
									velocity: event.velocity,
								},
							]
						: [],
				)
				.sort((a, b) => a.time - b.time);
			const arrivals = lead.filter((note) => note.duration >= 1.5);
			expect(arrivals.length).toBeGreaterThan(5);
			for (const arrival of arrivals) {
				if (arrival.duration > 2) {
					continue;
				}
				const at = lead.indexOf(arrival);
				const prev = lead[at - 1];
				const next = lead[at + 1];
				expect(prev?.velocity).toBeLessThan(arrival.velocity);
				expect(prev?.duration).toBeLessThan(arrival.duration);
				if ((next?.duration ?? 0) > 2) {
					// Handoff to the final hold: velocity still falls away.
					expect(next?.velocity).toBeLessThan(arrival.velocity);
					continue;
				}
				expect(next?.velocity).toBeLessThan(arrival.velocity);
				expect(next?.duration).toBeLessThan(arrival.duration);
			}
		},
	);

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i keeps accompaniment under the lead with a calm final fall",
		(seed) => {
			const { beats, events } = composeSonatina(seed);
			const leadVel = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead" ? [event.velocity] : [],
			);
			// Effective loudness: violin (-6) vs piano (-10-2 trim).
			const bassVel = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "bass" ? [event.velocity] : [],
			);
			const avg = (values: number[]): number =>
				values.reduce((sum, value) => sum + value, 0) / values.length;
			const gap = -6 + 20 * Math.log10(avg(bassVel) / avg(leadVel));
			expect(gap).toBeGreaterThanOrEqual(-8.5);
			expect(gap).toBeLessThanOrEqual(-5.5);
			const lead = events
				.flatMap((event) =>
					event.kind === "tone" && event.voice === "lead"
						? [
								{
									duration: event.duration,
									time: event.time,
									velocity: event.velocity,
								},
							]
						: [],
				)
				.sort((a, b) => a.time - b.time);
			const hold = lead[lead.length - 1] as {
				duration: number;
				time: number;
				velocity: number;
			};
			expect(hold.duration).toBeGreaterThan(3);
			expect(hold.velocity).toBeLessThan(Math.max(...leadVel));
			expect(beats - hold.time).toBeGreaterThanOrEqual(4);
		},
	);

	test("per-piece lifts vary the balance across seeds", () => {
		const gaps = [0, 1, 2, 3, 4, 5, 6, 7].map((seed) => {
			const { events } = composeSonatina(seed);
			const lead = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead" ? [event.velocity] : [],
			);
			const bass = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "bass" ? [event.velocity] : [],
			);
			const avg = (values: number[]): number =>
				values.reduce((sum, value) => sum + value, 0) / values.length;
			return -6 + 20 * Math.log10(avg(bass) / avg(lead));
		});
		expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.2);
	});
});

describe("sonatina dynamics arch", () => {
	function average(values: readonly number[]): number {
		return values.reduce((sum, value) => sum + value, 0) / values.length;
	}

	function leadVelocitiesIn(
		events: ReturnType<typeof composeSonatina>["events"],
		from: number,
		to: number,
	): number[] {
		return events.flatMap((event) =>
			event.kind === "tone" &&
			event.voice === "lead" &&
			event.time >= from &&
			event.time < to
				? [event.velocity]
				: [],
		);
	}

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i peaks the retransition above the opening quartile",
		(seed) => {
			const { events } = composeSonatina(seed);
			// Opening exposition quartile: first 5.5 bars of the fixed 22-bar
			// exposition. Peak window covers the retransition plus early
			// recap for every development length.
			const opening = leadVelocitiesIn(events, 0, 22);
			const peak = leadVelocitiesIn(events, 112, 152);
			expect(opening.length).toBeGreaterThan(0);
			expect(peak.length).toBeGreaterThan(0);
			expect(average(peak)).toBeGreaterThan(average(opening));
		},
	);

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i quiets the final hold below the piece maximum",
		(seed) => {
			const { events } = composeSonatina(seed);
			const lead = events.flatMap((event) =>
				event.kind === "tone" && event.voice === "lead"
					? [{ time: event.time, velocity: event.velocity }]
					: [],
			);
			const hold = lead.reduce((latest, note) =>
				note.time > latest.time ? note : latest,
			);
			expect(hold.velocity).toBeLessThan(
				Math.max(...lead.map((note) => note.velocity)),
			);
		},
	);
});

describe("sonatina articulation", () => {
	function average(values: readonly number[]): number {
		return values.reduce((sum, value) => sum + value, 0) / values.length;
	}

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i detaches development below the broadened coda",
		(seed) => {
			const { events } = composeSonatina(seed);
			const nonArrivalDurations = (from: number, to: number): number[] =>
				events.flatMap((event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.time >= from &&
					event.time < to &&
					event.duration < 1.5
						? [event.duration]
						: [],
				);
			// First development fragment vs last coda-body bar (always in
			// the body for every coda length).
			const development = nonArrivalDurations(88, 96);
			const { beats } = composeSonatina(seed);
			const coda = nonArrivalDurations(beats - 12, beats - 8);
			expect(development.length).toBeGreaterThan(0);
			expect(coda.length).toBeGreaterThan(0);
			expect(average(development)).toBeLessThan(average(coda));
		},
	);

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i thins coda bass below exposition density",
		(seed) => {
			const { beats, events } = composeSonatina(seed);
			const bassIn = (from: number, to: number): number =>
				events.filter(
					(event) =>
						event.kind === "tone" &&
						event.voice === "bass" &&
						event.time >= from &&
						event.time < to,
				).length;
			const expositionPerBar = bassIn(0, 88) / 22;
			// Last coda-body bar: one bar window always inside the body.
			const codaPerBar = bassIn(beats - 12, beats - 8) / 1;
			expect(expositionPerBar).toBe(8);
			expect(codaPerBar).toBeLessThan(expositionPerBar);
		},
	);
});

describe("sonatina tempo arch", () => {
	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i closes with a seeded rallentando below the nominal tempo",
		(seed) => {
			const { beats, tempo, tempoMap } = composeSonatina(seed);
			expect(tempoMap).toBeDefined();
			expect(tempoMap?.length).toBeGreaterThanOrEqual(4);
			expect(tempoMap?.length).toBeLessThanOrEqual(5);
			const map = tempoMap ?? [];
			for (let index = 1; index < map.length; index += 1) {
				expect(map[index]?.beat).toBeGreaterThan(map[index - 1]?.beat ?? 0);
			}
			expect(map[0]?.beat).toBe(0);
			expect(map[0]?.tempo).toBe(tempo);
			// Development lift: seeded +0–4% over nominal.
			expect(map[1]?.beat).toBe(SONATINA_EXPOSITION_BARS * 4);
			expect(map[1]?.tempo).toBeGreaterThanOrEqual(tempo);
			expect(map[1]?.tempo).toBeLessThanOrEqual(tempo * 1.04 + 1e-9);
			const last = map[map.length - 1];
			expect(last?.tempo).toBeLessThan(tempo);
			expect(last?.tempo).toBeGreaterThanOrEqual(70);
			const ratio = (last?.tempo ?? 0) / tempo;
			expect(ratio).toBeGreaterThanOrEqual(0.72 - 1e-9);
			expect(ratio).toBeLessThanOrEqual(0.82 + 1e-9);
			expect(last?.beat).toBe(beats - 8);
			expect(tempo).toBeGreaterThanOrEqual(100);
			expect(tempo).toBeLessThanOrEqual(132);
		},
	);

	test("is deterministic per seed and varies the arch across seeds", () => {
		expect(composeSonatina(11).tempoMap).toEqual(composeSonatina(11).tempoMap);
		const maps = new Set(
			[0, 1, 2, 3, 4, 5, 6, 7].map((seed) =>
				JSON.stringify(composeSonatina(seed).tempoMap),
			),
		);
		expect(maps.size).toBeGreaterThan(1);
	});

	test.each([0, 1, 2, 3, 4, 5, 6, 7])(
		"seed %i keeps mono order in musical time",
		(seed) => {
			const { events } = composeSonatina(seed);
			const byVoice = new Map<string, number[]>();
			for (const event of [...events].sort((a, b) => a.time - b.time)) {
				const key = event.kind === "tone" ? event.voice : event.kind;
				byVoice.set(key, [...(byVoice.get(key) ?? []), event.time]);
			}
			for (const times of byVoice.values()) {
				for (let index = 1; index < times.length; index += 1) {
					expect(times[index] as number).toBeGreaterThan(
						times[index - 1] as number,
					);
				}
			}
		},
	);
});
