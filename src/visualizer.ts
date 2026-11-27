export const PITCH_CLASSES = 12;
export const BARS_PER_SEMITONE = 8;
export const RING_BARS = PITCH_CLASSES * BARS_PER_SEMITONE;

const BAR_BASE_LENGTH = 6;
const BAR_LENGTH_RANGE = 44;
const GUIDE_RADIUS = 154;
const BAR_START_RADIUS = 168;

const SMOOTHING = 0.25;

const MIN_FOLD_HZ = 25;
const FOLDED_FLOOR_DB = -90;
const FOLDED_SPAN_DB = 60;
const FOLDED_EPSILON = 1e-12;

const LINEAR_FLOOR_DB = -100;
const LINEAR_SPAN_DB = 70;

const SILENCE: readonly number[] = new Array<number>(RING_BARS).fill(0);

// Offset of the IEC 61672 curve so 1 kHz reads 0 dB; computed from the
// same formula instead of a magic constant.
const A_WEIGHTING_REF_LOG = 20 * Math.log10(aWeightingRa(1000));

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
		const tint = spectralTint(spectrum);
		const focus = pitchFocus(levels);
		easeBars(viz.bars, levels);
		viz.scale = approach(viz.scale, 1 + Math.min(energy * 1.2, 0.12));
		viz.blur = approach(viz.blur, 18 - Math.min(energy * 40, 8));
		viz.saturate = approach(viz.saturate, 0.7 + focus * 0.6);
		viz.brightness = approach(viz.brightness, 0.85 + Math.min(energy * 2, 0.2));
		viz.hue = approach(viz.hue, (tint - 0.5) * 30);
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
	levels: readonly number[],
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
		const tip = BAR_START_RADIUS + BAR_BASE_LENGTH + level * BAR_LENGTH_RANGE;
		const x1 = center + Math.cos(angle) * BAR_START_RADIUS;
		const y1 = center + Math.sin(angle) * BAR_START_RADIUS;
		const x2 = center + Math.cos(angle) * tip;
		const y2 = center + Math.sin(angle) * tip;
		ctx.lineWidth = index % BARS_PER_SEMITONE === 0 ? 5 : 3;
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}
}

export function barLevels(
	spectrum: Float32Array,
	sampleRate = 48000,
): number[] {
	const powerBars = new Array<number>(RING_BARS).fill(0);
	const fftSize = spectrum.length * 2;
	for (let bin = 1; bin < spectrum.length; bin += 1) {
		const frequency = (bin * sampleRate) / fftSize;
		if (frequency < MIN_FOLD_HZ) {
			continue;
		}
		const db = spectrum[bin] ?? Number.NEGATIVE_INFINITY;
		if (!Number.isFinite(db)) {
			continue;
		}
		const weightedPower = 10 ** ((db + aWeightingDb(frequency)) / 10);
		if (weightedPower <= 0) {
			continue;
		}
		const position =
			(pitchClassPosition(frequency) / PITCH_CLASSES) * RING_BARS;
		const floored = Math.floor(position);
		const base = floored % RING_BARS;
		const next = (base + 1) % RING_BARS;
		const fraction = position - floored;
		powerBars[base] = (powerBars[base] ?? 0) + weightedPower * (1 - fraction);
		powerBars[next] = (powerBars[next] ?? 0) + weightedPower * fraction;
	}
	const levels = new Array<number>(RING_BARS);
	for (let bar = 0; bar < RING_BARS; bar += 1) {
		const power = powerBars[bar] ?? 0;
		const db = 10 * Math.log10(power + FOLDED_EPSILON);
		levels[bar] = clamp01((db - FOLDED_FLOOR_DB) / FOLDED_SPAN_DB);
	}
	return levels;
}

// Hue driver: where the raw spectrum sits from dark (0) to bright (1).
// Kept on the linear dB scale so wash reads in the middle; the folded
// power scale behind barLevels would bunch everything at the top.
export function spectralTint(spectrum: Float32Array): number {
	let weighted = 0;
	let total = 0;
	for (let i = 0; i < spectrum.length; i += 1) {
		const db = spectrum[i] ?? Number.NEGATIVE_INFINITY;
		const level = clamp01((db - LINEAR_FLOOR_DB) / LINEAR_SPAN_DB);
		weighted += i * level;
		total += level;
	}
	return total <= 0 || spectrum.length < 2
		? 0
		: weighted / total / (spectrum.length - 1);
}

// Saturate driver: how concentrated the folded levels are, as one minus
// normalized entropy. Silence reads unfocused, wash near zero, a pure
// tone near one.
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

export function waveformRms(samples: Float32Array): number {
	let sum = 0;
	for (const sample of samples) {
		sum += sample * sample;
	}
	return Math.sqrt(sum / samples.length);
}

export function aWeightingDb(frequencyHz: number): number {
	return 20 * Math.log10(aWeightingRa(frequencyHz)) - A_WEIGHTING_REF_LOG;
}

export function pitchClassPosition(frequencyHz: number): number {
	if (!(frequencyHz > 0)) {
		throw new RangeError(`frequency must be positive, got ${frequencyHz}`);
	}
	const semitonesFromA = 12 * Math.log2(frequencyHz / 440);
	return ((semitonesFromA % PITCH_CLASSES) + PITCH_CLASSES) % PITCH_CLASSES;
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

function clamp01(value: number): number {
	return Math.max(0, Math.min(1, value));
}

function easeBars(bars: number[], targets: readonly number[]): void {
	for (let i = 0; i < RING_BARS; i += 1) {
		bars[i] = approach(bars[i] ?? 0, targets[i] ?? 0);
	}
}

function approach(current: number, target: number): number {
	return current + (target - current) * SMOOTHING;
}
