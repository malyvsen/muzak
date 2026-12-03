// Character vector for a carol motif: pure features from offsets and
// beatsPerNote plus derived affects in [0,1]. No per-carol tables.
export interface CarolNotes {
	beatsPerNote: readonly number[];
	offsets: readonly number[];
}

export interface CarolCharacter {
	beatVariance: number;
	calm: number;
	density: number;
	drive: number;
	grandeur: number;
	maxLeap: number;
	meanBeat: number;
	meanStep: number;
	noteCount: number;
	range: number;
	stepwiseFraction: number;
	totalBeats: number;
}

export function carolCharacter(motif: CarolNotes): CarolCharacter {
	const noteCount = motif.offsets.length;
	const totalBeats = motif.beatsPerNote.reduce((sum, beats) => sum + beats, 0);
	const density = noteCount / totalBeats;
	const meanBeat = totalBeats / noteCount;
	const beatVariance =
		motif.beatsPerNote.reduce(
			(sum, beats) => sum + (beats - meanBeat) ** 2,
			0,
		) / noteCount;
	const range = Math.max(...motif.offsets) - Math.min(...motif.offsets);
	const steps: number[] = [];
	for (let index = 1; index < motif.offsets.length; index += 1) {
		steps.push(
			Math.abs(
				(motif.offsets[index] as number) - (motif.offsets[index - 1] as number),
			),
		);
	}
	const meanStep =
		steps.length === 0
			? 0
			: steps.reduce((sum, step) => sum + step, 0) / steps.length;
	const maxLeap = steps.length === 0 ? 0 : Math.max(...steps);
	const stepwiseFraction =
		steps.length === 0
			? 1
			: steps.filter((step) => step <= 2).length / steps.length;
	return {
		beatVariance,
		calm: sigmoid(
			2 * stepwiseFraction +
				meanBeat -
				0.8 * density -
				4 * beatVariance -
				0.08 * range,
		),
		density,
		drive: sigmoid(
			density + 0.4 * meanStep + 0.05 * maxLeap - stepwiseFraction - 2,
		),
		grandeur: sigmoid(5 * beatVariance + 0.25 * meanStep + 0.12 * maxLeap - 1),
		maxLeap,
		meanBeat,
		meanStep,
		noteCount,
		range,
		stepwiseFraction,
		totalBeats,
	};
}

function sigmoid(x: number): number {
	return 1 / (1 + Math.exp(-x));
}
