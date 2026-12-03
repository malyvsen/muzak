import { describe, expect, test } from "vitest";
import { orderEventsByTime } from "../compositions";
import { expectDispatchedInOrder, recordDispatch } from "../fakeTone";
import { coverageGaps, SAMPLE_MAPS } from "../samples";
import { composePopPiece } from "./compose";
import { POP_TEMPO_MAX, POP_TEMPO_MIN, popBeatsRange } from "./theory";

function toneMidis(
	events: ReturnType<typeof composePopPiece>["events"],
	voice: string,
): number[] {
	return events
		.filter((event) => event.kind === "tone" && event.voice === voice)
		.map((event) => (event.kind === "tone" ? event.midi : 0));
}

describe("pop composer form", () => {
	test("writes variable-length pieces in multiple whole bars", () => {
		const pieces = Array.from({ length: 12 }, (_, index) =>
			composePopPiece(index + 1),
		);
		const beats = pieces.map((piece) => piece.beats);
		const range = popBeatsRange();
		for (const piece of pieces) {
			expect(piece.beats % 4).toBe(0);
			expect(piece.beats).toBeGreaterThanOrEqual(range.min);
			expect(piece.beats).toBeLessThanOrEqual(range.max);
			expect(piece.tempo).toBeGreaterThanOrEqual(POP_TEMPO_MIN);
			expect(piece.tempo).toBeLessThanOrEqual(POP_TEMPO_MAX);
		}
		expect(new Set(beats).size).toBeGreaterThan(1);
	});

	test("follows intro-stanza-prechorus-refrain-bridge-final-outro with tiling", () => {
		const piece = composePopPiece(3);
		const names = piece.sections.map((section) => section.name);
		expect(names).toEqual([
			"intro",
			"stanza",
			"prechorus",
			"refrain",
			"bridge",
			"final",
			"outro",
		]);
		const prechorus = piece.sections.find(
			(section) => section.name === "prechorus",
		);
		expect(prechorus?.bars).toBe(4);
		let cursor = 0;
		for (const section of piece.sections) {
			expect(section.beats).toBe(section.bars * 4);
			expect(section.startBeat).toBe(cursor);
			cursor += section.beats;
		}
		expect(cursor).toBe(piece.beats);
	});
});

describe("pop composer contract", () => {
	test("ends with an authentic cadence on the lifted tonic", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			const bass = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const lead = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const lastBass = bass[bass.length - 1];
			const lastLead = lead[lead.length - 1];
			if (lastBass?.kind !== "tone" || lastLead?.kind !== "tone") {
				throw new Error("Missing bass or lead line");
			}
			const lifted = (piece.key.tonicPc + 2) % 12;
			expect(lastBass.midi % 12).toBe(lifted);
			expect(lastLead.midi % 12).toBe(lifted);
			const penultimate = bass[bass.length - 2];
			if (penultimate?.kind === "tone") {
				const dominant = (lifted + 7) % 12;
				const leading = (lifted + 11) % 12;
				expect([dominant, leading, lifted]).toContain(penultimate.midi % 12);
			}
		}
	});

	test("keeps every voice inside its sample range", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			for (const midi of toneMidis(piece.events, "bass")) {
				expect(midi).toBeGreaterThanOrEqual(36);
				expect(midi).toBeLessThanOrEqual(60);
				expect(coverageGaps(SAMPLE_MAPS.cello, midi, midi)).toEqual([]);
			}
			for (const midi of toneMidis(piece.events, "pad")) {
				expect(midi).toBeGreaterThanOrEqual(60);
				expect(midi).toBeLessThanOrEqual(91);
				expect(coverageGaps(SAMPLE_MAPS.piano, midi, midi)).toEqual([]);
			}
			for (const midi of toneMidis(piece.events, "lead")) {
				expect(midi).toBeGreaterThanOrEqual(72);
				expect(midi).toBeLessThanOrEqual(84);
				expect(coverageGaps(SAMPLE_MAPS.violin, midi, midi)).toEqual([]);
			}
		}
	});

	test("writes a singable violin line with phrases and a refrain lift", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			const lead = piece.events
				.filter((event) => event.kind === "tone" && event.voice === "lead")
				.filter((event) => event.kind === "tone");
			expect(lead.length).toBeGreaterThan(4);
			let leaps = 0;
			for (let index = 1; index < lead.length; index += 1) {
				const previous = lead[index - 1];
				const current = lead[index];
				if (previous?.kind !== "tone" || current?.kind !== "tone") {
					continue;
				}
				expect(current.time).toBeGreaterThanOrEqual(
					previous.time + previous.duration - 0.01,
				);
				if (Math.abs(current.midi - previous.midi) > 5) {
					leaps += 1;
				}
			}
			expect(leaps / lead.length).toBeLessThan(0.1);
		}
		const piece = composePopPiece(5);
		const stanza = piece.sections.find((section) => section.name === "stanza");
		const refrain = piece.sections.find(
			(section) => section.name === "refrain",
		);
		const final = piece.sections.find((section) => section.name === "final");
		if (stanza === undefined || refrain === undefined || final === undefined) {
			throw new Error("Missing stanza, refrain, or final");
		}
		const avg = (start: number, end: number): number => {
			const notes = piece.events.filter(
				(event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.time >= start &&
					event.time < end,
			);
			const midis = notes.map((event) =>
				event.kind === "tone" ? event.midi : 0,
			);
			return (
				midis.reduce((sum, midi) => sum + midi, 0) / Math.max(1, midis.length)
			);
		};
		expect(
			avg(refrain.startBeat, refrain.startBeat + refrain.beats),
		).toBeGreaterThan(
			avg(stanza.startBeat, stanza.startBeat + stanza.beats) - 1.0,
		);
		expect(avg(final.startBeat, final.startBeat + final.beats)).toBeGreaterThan(
			avg(stanza.startBeat, stanza.startBeat + stanza.beats) - 0.5,
		);
	});

	test("sings a hook refrain twice with long holds at higher tessitura", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			const refrain = piece.sections.find(
				(section) => section.name === "refrain",
			) as { startBeat: number; beats: number };
			const stanza = piece.sections.find(
				(section) => section.name === "stanza",
			) as { startBeat: number; beats: number };
			const leadIn = (start: number, end: number) =>
				piece.events
					.filter(
						(event) =>
							event.kind === "tone" &&
							event.voice === "lead" &&
							event.time >= start &&
							event.time < end,
					)
					.sort((a, b) => a.time - b.time)
					.map((event) => (event.kind === "tone" ? event : null))
					.filter((event) => event !== null);
			const refrainNotes = leadIn(
				refrain.startBeat,
				refrain.startBeat + refrain.beats,
			);
			expect(refrainNotes.length).toBeGreaterThan(4);
			expect(refrainNotes.some((note) => note.duration >= 2)).toBe(true);
			const half = 16;
			const first = leadIn(refrain.startBeat, refrain.startBeat + half);
			const second = leadIn(
				refrain.startBeat + half,
				refrain.startBeat + half * 2,
			);
			expect(first.length).toBe(second.length);
			for (let index = 0; index < first.length; index += 1) {
				expect(second[index]?.duration).toBeCloseTo(
					first[index]?.duration ?? 0,
					5,
				);
				if (index > 0) {
					const firstGap =
						(first[index]?.time ?? 0) - (first[index - 1]?.time ?? 0);
					const secondGap =
						(second[index]?.time ?? 0) - (second[index - 1]?.time ?? 0);
					expect(secondGap).toBeCloseTo(firstGap, 5);
				}
			}
			const avgPitch = (start: number, end: number): number => {
				const notes = leadIn(start, end);
				return (
					notes.reduce((sum, note) => sum + note.midi, 0) /
					Math.max(1, notes.length)
				);
			};
			const avgVel = (start: number, end: number): number => {
				const notes = piece.events.filter(
					(event) =>
						event.kind === "tone" &&
						event.voice === "lead" &&
						event.time >= start &&
						event.time < end,
				);
				const vels = notes.map((event) =>
					event.kind === "tone" ? event.velocity : 0,
				);
				return vels.reduce((sum, v) => sum + v, 0) / Math.max(1, vels.length);
			};
			expect(
				avgPitch(refrain.startBeat, refrain.startBeat + refrain.beats),
			).toBeGreaterThan(
				avgPitch(stanza.startBeat, stanza.startBeat + stanza.beats) + 1.0,
			);
			expect(
				avgVel(refrain.startBeat, refrain.startBeat + refrain.beats),
			).toBeGreaterThan(
				avgVel(stanza.startBeat, stanza.startBeat + stanza.beats) + 0.02,
			);
		}
	});

	test("leaves a one-bar violin gap in the bridge with lifted final tonic", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			const bridge = piece.sections.find(
				(section) => section.name === "bridge",
			) as { startBeat: number; beats: number };
			const gapNotes = piece.events.filter(
				(event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.time >= bridge.startBeat &&
					event.time < bridge.startBeat + 4,
			);
			expect(gapNotes).toHaveLength(0);
			const afterGap = piece.events.filter(
				(event) =>
					event.kind === "tone" &&
					event.voice === "lead" &&
					event.time >= bridge.startBeat + 4 &&
					event.time < bridge.startBeat + bridge.beats,
			);
			expect(afterGap.length).toBeGreaterThan(0);
			const bass = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const lead = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const lastBass = bass[bass.length - 1];
			const lastLead = lead[lead.length - 1];
			if (lastBass?.kind !== "tone" || lastLead?.kind !== "tone") {
				throw new Error("Missing final line");
			}
			expect(lastLead.midi % 12).toBe(lastBass.midi % 12);
		}
	});

	test("contrasts sparse stanza against full refrain", () => {
		const piece = composePopPiece(7);
		const stanza = piece.sections.find((section) => section.name === "stanza");
		const refrain = piece.sections.find(
			(section) => section.name === "refrain",
		);
		if (stanza === undefined || refrain === undefined) {
			throw new Error("Missing stanza or refrain");
		}
		const density = (start: number, end: number): number => {
			const count = piece.events.filter(
				(event) => event.time >= start && event.time < end,
			).length;
			return count / (end - start);
		};
		expect(
			density(refrain.startBeat, refrain.startBeat + refrain.beats),
		).toBeGreaterThan(
			density(stanza.startBeat, stanza.startBeat + stanza.beats),
		);
	});

	test("colors refrain with vintage families, ache, and whole-step lift", () => {
		for (let seed = 1; seed <= 8; seed += 1) {
			const piece = composePopPiece(seed);
			const tonic = piece.key.tonicPc % 12;
			const lifted = (tonic + 2) % 12;
			const bassAt = (time: number): number[] =>
				piece.events
					.filter(
						(event) =>
							event.kind === "tone" &&
							event.voice === "bass" &&
							event.time >= time &&
							event.time < time + 4,
					)
					.map((event) => (event.kind === "tone" ? event.midi % 12 : -1));
			const refrain = piece.sections.find(
				(section) => section.name === "refrain",
			) as { startBeat: number; beats: number };
			const final = piece.sections.find(
				(section) => section.name === "final",
			) as { startBeat: number; beats: number };
			const prechorus = piece.sections.find(
				(section) => section.name === "prechorus",
			) as { startBeat: number; beats: number };
			const bridge = piece.sections.find(
				(section) => section.name === "bridge",
			) as { startBeat: number; beats: number };
			// Pre-chorus ends on dominant tension.
			const preLast = bassAt(prechorus.startBeat + prechorus.beats - 4);
			expect(preLast).toContain((tonic + 7) % 12);
			// Bridge feints deceptive once: penultimate dominant into submediant.
			const bridgePen = bassAt(bridge.startBeat + bridge.beats - 8);
			const bridgeLast = bassAt(bridge.startBeat + bridge.beats - 4);
			expect(bridgePen).toContain((tonic + 7) % 12);
			const submediant = piece.key.mode === "major" ? 9 : 8;
			expect(bridgeLast).toContain((tonic + submediant) % 12);
			// Refrain carries one borrowed ache per loop.
			const refrainPcs = new Set(
				piece.events
					.filter(
						(event) =>
							event.kind === "tone" &&
							event.voice === "bass" &&
							event.time >= refrain.startBeat &&
							event.time < refrain.startBeat + refrain.beats,
					)
					.map((event) => (event.kind === "tone" ? event.midi % 12 : -1)),
			);
			const borrowed = piece.key.mode === "major" ? 10 : 5;
			expect(refrainPcs.has((tonic + borrowed) % 12)).toBe(true);
			// Final lifts the same loop a whole step with matched shift.
			const refrainRoots = piece.events
				.filter(
					(event) =>
						event.kind === "tone" &&
						event.voice === "bass" &&
						event.time >= refrain.startBeat &&
						event.time < refrain.startBeat + refrain.beats &&
						event.time % 2 === refrain.startBeat % 2,
				)
				.map((event) => (event.kind === "tone" ? event.midi % 12 : -1));
			const finalRoots = piece.events
				.filter(
					(event) =>
						event.kind === "tone" &&
						event.voice === "bass" &&
						event.time >= final.startBeat &&
						event.time < final.startBeat + final.beats,
				)
				.map((event) => (event.kind === "tone" ? event.midi % 12 : -1));
			expect(finalRoots.length).toBeGreaterThan(0);
			expect(refrainRoots.length).toBeGreaterThan(0);
			for (const pc of finalRoots.slice(0, 4)) {
				expect(refrainRoots.some((root) => (root + 2) % 12 === pc)).toBe(true);
			}
			expect(
				bassAt(final.startBeat).some(
					(pc) =>
						pc === lifted ||
						pc === (lifted + 7) % 12 ||
						pc === (lifted + 5) % 12 ||
						pc === (lifted + 9) % 12 ||
						pc === (lifted + 8) % 12 ||
						pc === (lifted + 3) % 12 ||
						pc === (lifted + 10) % 12,
				),
			).toBe(true);
		}
	});

	test("builds stanza density into pre-chorus lift and refrain drive", () => {
		for (let seed = 1; seed <= 6; seed += 1) {
			const piece = composePopPiece(seed);
			const stanza = piece.sections.find(
				(section) => section.name === "stanza",
			) as { startBeat: number; beats: number };
			const prechorus = piece.sections.find(
				(section) => section.name === "prechorus",
			) as { startBeat: number; beats: number };
			const refrain = piece.sections.find(
				(section) => section.name === "refrain",
			) as { startBeat: number; beats: number };
			const density = (start: number, end: number): number => {
				const count = piece.events.filter(
					(event) => event.time >= start && event.time < end,
				).length;
				return count / (end - start);
			};
			const stanzaDensity = density(
				stanza.startBeat,
				stanza.startBeat + stanza.beats,
			);
			const lift = density(
				prechorus.startBeat,
				prechorus.startBeat + prechorus.beats,
			);
			const drive = density(
				refrain.startBeat,
				refrain.startBeat + refrain.beats,
			);
			expect(lift).toBeGreaterThan(stanzaDensity);
			expect(drive).toBeGreaterThan(lift);
		}
	});

	test("drops to near-silence for one beat before each refrain", () => {
		for (let seed = 1; seed <= 6; seed += 1) {
			const piece = composePopPiece(seed);
			const refrains = piece.sections.filter(
				(section) => section.name === "refrain" || section.name === "final",
			);
			for (const refrain of refrains) {
				const drop = refrain.startBeat - 1;
				const inDrop = piece.events.filter(
					(event) => event.time >= drop && event.time < drop + 1,
				);
				expect(inDrop.length).toBeLessThanOrEqual(3);
				const kicks = inDrop.filter((event) => event.kind === "kick");
				expect(kicks).toHaveLength(1);
				expect(
					inDrop.filter(
						(event) => event.kind === "hat" || event.kind === "clap",
					),
				).toHaveLength(0);
				const neighbor = piece.events.filter(
					(event) => event.time >= drop - 1 && event.time < drop,
				).length;
				expect(inDrop.length).toBeLessThan(neighbor);
			}
		}
	});

	test("uses only the pop voice set and drum kinds", () => {
		for (let seed = 1; seed <= 6; seed += 1) {
			const piece = composePopPiece(seed);
			const voices = new Set<string>();
			for (const event of piece.events) {
				expect(event.time).toBeGreaterThanOrEqual(0);
				expect(event.time).toBeLessThan(piece.beats);
				expect(event.velocity).toBeGreaterThan(0);
				expect(event.velocity).toBeLessThanOrEqual(1);
				if (event.kind === "tone") {
					expect(event.duration).toBeGreaterThan(0);
					voices.add(event.voice);
				} else {
					expect(["kick", "clap", "hat"]).toContain(event.kind);
				}
			}
			expect(voices.has("bass")).toBe(true);
			expect(voices.has("lead")).toBe(true);
			expect(voices.has("pad")).toBe(true);
			for (const voice of voices) {
				expect(["bass", "lead", "pad", "trumpet"]).toContain(voice);
			}
		}
	});

	test("carries a per-piece counter-voice only in bridge and final lift", () => {
		for (let seed = 1; seed <= 10; seed += 1) {
			const piece = composePopPiece(seed);
			const bridge = piece.sections.find(
				(section) => section.name === "bridge",
			) as { startBeat: number; beats: number };
			const final = piece.sections.find(
				(section) => section.name === "final",
			) as { startBeat: number; beats: number };
			const counter = piece.events.filter(
				(event) => event.kind === "tone" && event.voice === "trumpet",
			);
			expect(counter.length).toBeGreaterThan(0);
			for (const event of counter) {
				if (event.kind !== "tone") {
					continue;
				}
				expect(event.midi).toBeGreaterThanOrEqual(69);
				expect(event.midi).toBeLessThanOrEqual(84);
				expect(
					coverageGaps(SAMPLE_MAPS.trumpet, event.midi, event.midi),
				).toEqual([]);
				const inBridge =
					event.time >= bridge.startBeat &&
					event.time < bridge.startBeat + bridge.beats;
				const inFinal =
					event.time >= final.startBeat &&
					event.time < final.startBeat + final.beats;
				expect(inBridge || inFinal).toBe(true);
			}
			const times = counter.map((event) => event.time).sort((a, b) => a - b);
			for (let index = 1; index < times.length; index += 1) {
				expect(times[index]).toBeGreaterThan(times[index - 1] as number);
			}
			// Never duplicates the violin hook rhythm: onset gaps differ.
			const leadFinal = piece.events
				.filter(
					(event) =>
						event.kind === "tone" &&
						event.voice === "lead" &&
						event.time >= final.startBeat &&
						event.time < final.startBeat + final.beats,
				)
				.sort((a, b) => a.time - b.time);
			const leadGaps: number[] = [];
			for (let index = 1; index < leadFinal.length; index += 1) {
				leadGaps.push(
					(leadFinal[index]?.time ?? 0) - (leadFinal[index - 1]?.time ?? 0),
				);
			}
			const counterFinal = counter
				.filter(
					(event) =>
						event.time >= final.startBeat &&
						event.time < final.startBeat + final.beats,
				)
				.sort((a, b) => a.time - b.time);
			const counterGaps: number[] = [];
			for (let index = 1; index < counterFinal.length; index += 1) {
				counterGaps.push(
					(counterFinal[index]?.time ?? 0) -
						(counterFinal[index - 1]?.time ?? 0),
				);
			}
			expect(counterGaps.join(",")).not.toBe(leadGaps.join(","));
			// Mix keeps violin forward with counter tucked underneath.
			const avg = (voice: string): number => {
				const values = piece.events.flatMap((event) =>
					event.kind === "tone" && event.voice === voice
						? [event.velocity]
						: [],
				);
				return values.reduce((sum, v) => sum + v, 0) / values.length;
			};
			expect(avg("lead")).toBeGreaterThan(avg("trumpet"));
		}
	});

	test("dispatches in non-decreasing time per voice without mono collisions", () => {
		for (let seed = 1; seed <= 6; seed += 1) {
			const piece = composePopPiece(seed);
			const seen = recordDispatch(piece.events, 100, 60 / piece.tempo);
			expect(seen).toHaveLength(piece.events.length);
			expectDispatchedInOrder(seen);
			for (const voice of ["bass", "trumpet", "kick", "hat", "clap"]) {
				const times = piece.events
					.filter((event) =>
						event.kind === "tone"
							? event.voice === voice
							: event.kind === voice,
					)
					.map((event) => event.time)
					.sort((a, b) => a - b);
				for (let index = 1; index < times.length; index += 1) {
					expect(times[index]).toBeGreaterThan(times[index - 1] as number);
				}
			}
		}
	});

	test("one-beat slices cover a full piece exactly once", () => {
		const piece = composePopPiece(21);
		const full = recordDispatch(piece.events, 10, 60 / piece.tempo);
		const sliced: typeof full = [];
		for (let slice = 0; slice < piece.beats; slice += 1) {
			const sliceEvents = piece.events.filter(
				(event) => event.time >= slice && event.time < slice + 1,
			);
			sliced.push(
				...recordDispatch(orderEventsByTime(sliceEvents), 10, 60 / piece.tempo),
			);
		}
		expect(sliced).toEqual(full);
	});

	test("balances cello and pad under the lead with forward drums", () => {
		const celloGaps: number[] = [];
		for (let seed = 1; seed <= 12; seed += 1) {
			const piece = composePopPiece(seed);
			const avg = (
				filter: (event: (typeof piece.events)[number]) => boolean,
			): number => {
				const values = piece.events.flatMap((event) =>
					filter(event) && "velocity" in event ? [event.velocity] : [],
				);
				return values.reduce((sum, value) => sum + value, 0) / values.length;
			};
			const bass = avg(
				(event) => event.kind === "tone" && event.voice === "bass",
			);
			const pad = avg(
				(event) => event.kind === "tone" && event.voice === "pad",
			);
			const lead = avg(
				(event) => event.kind === "tone" && event.voice === "lead",
			);
			const kick = avg((event) => event.kind === "kick");
			const hat = avg((event) => event.kind === "hat");
			const clap = avg((event) => event.kind === "clap");
			// Effective: cello (-8) vs violin lead (-6), pad (-10-3 trim).
			const celloGap = -2 + 20 * Math.log10(bass / lead);
			const padGap = -7 + 20 * Math.log10(pad / lead);
			expect(celloGap).toBeGreaterThanOrEqual(-6.5);
			expect(celloGap).toBeLessThanOrEqual(-2.5);
			expect(padGap).toBeGreaterThanOrEqual(-12.5);
			expect(padGap).toBeLessThanOrEqual(-8);
			// Kick/clap/hats forward: refrain kick 0.7, hats audible.
			expect(kick).toBeGreaterThan(0.5);
			expect(hat).toBeGreaterThan(0.3);
			expect(clap).toBeGreaterThan(0.35);
			celloGaps.push(celloGap);
		}
		expect(Math.max(...celloGaps) - Math.min(...celloGaps)).toBeGreaterThan(
			0.2,
		);
	});
});
