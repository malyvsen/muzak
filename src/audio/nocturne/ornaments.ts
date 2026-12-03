// Pure Chopin-style ornament vocabulary for the nocturne composer: each
// builder returns MIDI lists in the melody band, so compose.ts only adds
// timing and velocity. No RNG here; callers pick variants per seed.
import {
	diatonicNeighbor,
	isDiatonic,
	MELODY_HIGH,
	MELODY_LOW,
	type NocturneKey,
} from "./theory";

export function buildTurn(key: NocturneKey, main: number): number[] {
	const upper = diatonicNeighbor(key, main, 1);
	const lower = diatonicNeighbor(key, main, -1);
	return [upper, main, lower, main];
}

export function buildMordent(key: NocturneKey, main: number): number[] {
	return [diatonicNeighbor(key, main, 1), main];
}

export function buildShortFioritura(
	key: NocturneKey,
	from: number,
	toward: number,
): number[] {
	// Step from the current structural pitch toward the next one, stopping
	// at the diatonic neighbor before it, so the run always resolves
	// stepwise into the next downbeat instead of overshooting it.
	const step: 1 | -1 = toward >= from ? 1 : -1;
	const back: 1 | -1 = step === 1 ? -1 : 1;
	const target = diatonicNeighbor(key, toward, back);
	const notes: number[] = [];
	let pitch = from;
	for (let s = 0; s < 4; s += 1) {
		const nextPitch = diatonicNeighbor(key, pitch, step);
		if (step === 1 ? nextPitch > target : nextPitch < target) {
			break;
		}
		notes.push(nextPitch);
		pitch = nextPitch;
		if (pitch === target) {
			break;
		}
	}
	if (notes.length === 0) {
		notes.push(diatonicNeighbor(key, from, 1), diatonicNeighbor(key, from, -1));
	}
	return notes;
}

export function buildFiorituraRun(
	key: NocturneKey,
	from: number,
	toward: number,
	noteCount: number,
): number[] {
	if (!Number.isInteger(noteCount) || noteCount < 1 || noteCount > 11) {
		throw new Error(`Fioritura run needs 1–11 notes: ${String(noteCount)}`);
	}
	const step: 1 | -1 = toward >= from ? 1 : -1;
	const back: 1 | -1 = step === 1 ? -1 : 1;
	const target = diatonicNeighbor(key, toward, back);
	const notes = [target];
	while (notes.length < noteCount) {
		notes.unshift(diatonicNeighbor(key, notes[0] as number, back));
	}
	return notes;
}

export function buildChromaticApproach(
	key: NocturneKey,
	from: number,
	toward: number,
	chromaticNotes: 1 | 2 = 1,
): number[] {
	if (chromaticNotes !== 1 && chromaticNotes !== 2) {
		throw new Error(
			`Chromatic approach needs 1–2 chromatic notes: ${String(chromaticNotes)}`,
		);
	}
	const step: 1 | -1 = toward >= from ? 1 : -1;
	const back: 1 | -1 = step === 1 ? -1 : 1;
	const tail =
		chromaticNotes === 1 ? [toward - step] : [toward - 2 * step, toward - step];
	const inRange = tail.filter(
		(midi) => midi >= MELODY_LOW && midi <= MELODY_HIGH,
	);
	const notes =
		inRange.length > 0 ? [...inRange] : [diatonicNeighbor(key, toward, back)];
	for (let i = 0; i < 3; i += 1) {
		notes.unshift(diatonicNeighbor(key, notes[0] as number, back));
	}
	return notes;
}

export function buildTrill(key: NocturneKey, main: number): number[] {
	const upper = diatonicNeighbor(key, main, 1);
	const lower = diatonicNeighbor(key, main, -1);
	return [main, upper, main, lower, main];
}

export function buildChromaticTurn(key: NocturneKey, main: number): number[] {
	const upper = diatonicNeighbor(key, main, 1);
	const semitone = main - 1;
	const lower =
		semitone >= MELODY_LOW && semitone <= MELODY_HIGH
			? semitone
			: diatonicNeighbor(key, main, -1);
	return [upper, main, lower, main];
}

export function buildDoubleThird(
	key: NocturneKey,
	next: number,
): [number, number] {
	const grace = diatonicNeighbor(key, next, 1);
	const below = thirdNear(key, grace, -1);
	if (below !== null) {
		return [grace, below];
	}
	const above = thirdNear(key, grace, 1);
	if (above !== null) {
		return [above, grace];
	}
	throw new Error(`No double-third grace for ${String(next)} in range`);
}

function thirdNear(
	key: NocturneKey,
	pitch: number,
	direction: 1 | -1,
): number | null {
	for (const interval of [4, 3]) {
		const candidate = pitch + direction * interval;
		if (
			candidate >= MELODY_LOW &&
			candidate <= MELODY_HIGH &&
			isDiatonic(key, candidate)
		) {
			return candidate;
		}
	}
	return null;
}
