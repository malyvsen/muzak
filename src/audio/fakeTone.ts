import type * as Tone from "tone";
import { expect, type Mock, vi } from "vitest";
import { type MusicEvent, orderEventsByTime } from "./compositions";
import type { VoiceSet } from "./voices";

export interface FakeNode {
	connect: Mock;
	disconnect: Mock;
	dispose: Mock;
	fan: Mock;
	gain: { rampTo: Mock; value: number };
	start: Mock;
	stop: Mock;
	triggerAttackRelease: Mock;
}

export interface FakeSampler {
	connect: Mock;
	disconnect: Mock;
	dispose: Mock;
	triggerAttackRelease: Mock;
}

export interface FakeToneRecord {
	args: unknown[];
	instance: FakeNode;
	kind: string;
}

export const MONO_KINDS = new Set(["MonoSynth", "MembraneSynth", "NoiseSynth"]);

export function createFakeNodeClass(
	kind: string,
	nodes: FakeToneRecord[],
	monoKinds: Set<string> = MONO_KINDS,
): new (
	...args: unknown[]
) => FakeNode {
	return class {
		readonly connect = vi.fn();
		readonly disconnect = vi.fn();
		readonly dispose = vi.fn();
		readonly fan = vi.fn();
		readonly start = vi.fn();
		readonly stop = vi.fn();
		lastTime = -Infinity;
		readonly triggerAttackRelease = vi.fn((...args: unknown[]) => {
			if (monoKinds.has(kind)) {
				// NoiseSynth omits duration: (note, time, velocity).
				const timeIndex = kind === "NoiseSynth" ? 1 : 2;
				const time = args[timeIndex];
				if (typeof time === "number") {
					if (!(time > this.lastTime)) {
						throw new Error(
							`Start time must be strictly greater than previous start time (${String(time)} <= ${String(this.lastTime)})`,
						);
					}
					this.lastTime = time;
				}
			}
		});
		gain = { rampTo: vi.fn(), value: 1 };
		constructor(...args: unknown[]) {
			if (kind === "Gain" && typeof args[0] === "number") {
				this.gain.value = args[0];
			}
			nodes.push({ args, instance: this as unknown as FakeNode, kind });
		}
	} as unknown as new (
		...args: unknown[]
	) => FakeNode;
}

export function nodesOf(nodes: FakeToneRecord[], kind: string): FakeNode[] {
	return nodes
		.filter((node) => node.kind === kind)
		.map((node) => node.instance);
}

// Per-node trigger times in dispatch order; NoiseSynth omits duration.
export function scheduledTimes(
	nodes: FakeToneRecord[],
	kind: string,
): number[][] {
	const timeIndex = kind === "NoiseSynth" ? 1 : 2;
	return nodesOf(nodes, kind).map((node) =>
		node.triggerAttackRelease.mock.calls.map(
			(call) => call[timeIndex] as number,
		),
	);
}

export function makeSampler(): FakeSampler {
	return {
		connect: vi.fn(),
		disconnect: vi.fn(),
		dispose: vi.fn(),
		triggerAttackRelease: vi.fn(),
	};
}

export function toSampler(fake: FakeSampler): Tone.Sampler {
	return fake as unknown as Tone.Sampler;
}

export function recordDispatch(
	events: MusicEvent[],
	baseTime = 100,
	rate = 60 / 128,
): { event: MusicEvent; time: number }[] {
	const seen: { event: MusicEvent; time: number }[] = [];
	const voices: VoiceSet = {
		dispose: () => {},
		trigger: (event, time) => {
			seen.push({ event, time });
		},
	};
	for (const event of orderEventsByTime(events)) {
		voices.trigger(event, baseTime + event.time * rate);
	}
	return seen;
}

function voiceKey(event: MusicEvent): string {
	return event.kind === "tone" ? `tone:${event.voice}` : event.kind;
}

export function expectDispatchedInOrder(
	seen: { event: MusicEvent; time: number }[],
): void {
	const times = seen.map((entry) => entry.time);
	expect(times).toEqual([...times].sort((a, b) => a - b));
	const byVoice = new Map<string, number[]>();
	for (const entry of seen) {
		const key = voiceKey(entry.event);
		const group = byVoice.get(key) ?? [];
		group.push(entry.time);
		byVoice.set(key, group);
	}
	for (const group of byVoice.values()) {
		expect(group).toEqual([...group].sort((a, b) => a - b));
	}
}
