export const RING_BARS = 96;
export const PITCH_CLASSES = 12;
export const BARS_PER_SEMITONE = 8;

export interface VisualState {
	bars: number[];
	blur: number;
	brightness: number;
	hue: number;
	saturate: number;
	scale: number;
}

export function createVisualState(): VisualState {
	return {
		bars: new Array<number>(RING_BARS).fill(0),
		blur: 18,
		brightness: 0.8,
		hue: 0,
		saturate: 0.7,
		scale: 1,
	};
}

export function updateVisuals(
	viz: VisualState,
	spectrum: Float32Array | null,
	samples: Float32Array | null,
	sampleRate = 48000,
): void {
	if (spectrum !== null && samples !== null) {
		const levels = barLevels(spectrum, sampleRate);
		const energy = waveformRms(samples);
		const center = linearBrightness(spectrum);
		const focus = pitchFocus(levels);
		easeBars(viz.bars, levels);
		viz.scale = approach(viz.scale, 1 + Math.min(energy * 1.2, 0.12));
		viz.blur = approach(viz.blur, 18 - Math.min(energy * 40, 8));
		viz.saturate = approach(viz.saturate, 0.7 + focus * 0.6);
		viz.brightness = approach(viz.brightness, 0.85 + Math.min(energy * 2, 0.2));
		viz.hue = approach(viz.hue, (center - 0.5) * 30);
		return;
	}
	easeBars(viz.bars, SILENCE);
	viz.scale = approach(viz.scale, 1);
	viz.blur = approach(viz.blur, 18);
	viz.saturate = approach(viz.saturate, 0.7);
	viz.brightness = approach(viz.brightness, 0.8);
	viz.hue = approach(viz.hue, 0);
}

export function drawRing(
	ctx: CanvasRenderingContext2D,
	size: number,
	levels: number[],
): void {
	const center = size / 2;
	ctx.clearRect(0, 0, size, size);
	ctx.strokeStyle = "rgba(232, 230, 225, 0.18)";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.arc(center, center, GUIDE_RADIUS, 0, Math.PI * 2);
	ctx.stroke();
	ctx.strokeStyle = "rgba(232, 230, 225, 0.6)";
	ctx.lineCap = "round";
	for (const [index, level] of levels.entries()) {
		const angle = (index / levels.length) * Math.PI * 2 - Math.PI / 2;
		const tip = BAR_INNER + REST_BAR + level * BAR_SPAN;
		const x1 = center + Math.cos(angle) * BAR_INNER;
		const y1 = center + Math.sin(angle) * BAR_INNER;
		const x2 = center + Math.cos(angle) * tip;
		const y2 = center + Math.sin(angle) * tip;
		ctx.lineWidth = index % 8 === 0 ? 5 : 3;
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}
}

export function barLevels(
	spectrum: Float32Array,
	_sampleRate = 48000,
): number[] {
	const levels = new Array<number>(RING_BARS).fill(0);
	const perBar = Math.max(1, Math.floor(spectrum.length / RING_BARS));
	for (let bar = 0; bar < RING_BARS; bar += 1) {
		let sum = 0;
		for (let i = 0; i < perBar; i += 1) {
			const db = spectrum[bar * perBar + i] ?? Number.NEGATIVE_INFINITY;
			sum += Math.max(0, Math.min(1, (db + 100) / 70));
		}
		levels[bar] = sum / perBar;
	}
	return levels;
}

export function waveformRms(samples: Float32Array): number {
	let sum = 0;
	for (const sample of samples) {
		sum += sample * sample;
	}
	return Math.sqrt(sum / samples.length);
}

export function spectralCentroid(levels: number[]): number {
	let weighted = 0;
	let total = 0;
	for (const [index, level] of levels.entries()) {
		weighted += index * level;
		total += level;
	}
	return total <= 0 ? 0 : weighted / total / (levels.length - 1);
}

export function aWeightingDb(frequencyHz: number): number {
	const reference = aWeightingRa(1000);
	return (
		20 * Math.log10(aWeightingRa(frequencyHz)) - 20 * Math.log10(reference)
	);
}

export function pitchClassPosition(frequencyHz: number): number {
	const semitonesFromA = 12 * Math.log2(frequencyHz / 440);
	return ((semitonesFromA % PITCH_CLASSES) + PITCH_CLASSES) % PITCH_CLASSES;
}

export function linearBrightness(spectrum: Float32Array): number {
	const normalized = new Array<number>(spectrum.length);
	for (let i = 0; i < spectrum.length; i += 1) {
		const db = spectrum[i] ?? Number.NEGATIVE_INFINITY;
		normalized[i] = Math.max(0, Math.min(1, (db + 100) / 70));
	}
	return spectralCentroid(normalized);
}

export function pitchFocus(levels: readonly number[]): number {
	let sum = 0;
	for (const level of levels) {
		sum += level;
	}
	if (sum <= 0) {
		return 0;
	}
	if (levels.length <= 1) {
		return 1;
	}
	let entropy = 0;
	for (const level of levels) {
		if (level <= 0) {
			continue;
		}
		const p = level / sum;
		entropy += p * Math.log(p);
	}
	return 1 + entropy / Math.log(levels.length);
}

function aWeightingRa(frequencyHz: number): number {
	const f2 = frequencyHz * frequencyHz;
	const f4 = f2 * f2;
	const numerator = 12194 * 12194 * f4;
	const denominator =
		(f2 + 20.6 * 20.6) *
		Math.sqrt((f2 + 107.7 * 107.7) * (f2 + 737.9 * 737.9)) *
		(f2 + 12194 * 12194);
	return numerator / denominator;
}

const REST_BAR = 6;
const BAR_SPAN = 44;
const GUIDE_RADIUS = 154;
const BAR_INNER = 168;

const SILENCE: readonly number[] = new Array<number>(RING_BARS).fill(0);

function easeBars(bars: number[], targets: readonly number[]): void {
	for (let i = 0; i < RING_BARS; i += 1) {
		bars[i] = approach(bars[i] ?? 0, targets[i] ?? 0);
	}
}

function approach(current: number, target: number): number {
	return current + (target - current) * 0.25;
}
