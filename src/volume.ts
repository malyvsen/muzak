export const VOLUME_COLS = 4;
export const VOLUME_ROWS = 10;
export const VOLUME_DOTS = VOLUME_COLS * VOLUME_ROWS;
export const VOLUME_STEP = Math.max(1, Math.round(100 / VOLUME_DOTS));

export function litDotCount(volume: number): number {
	return Math.round((volume / 100) * VOLUME_DOTS);
}

export function clampVolume(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

// fx runs 0 (left) to 1 (right), fy runs 0 (top) to 1 (bottom).
// The top edge is always 100; the bottom-left corner is 0.
export function volumeFromFractions(fx: number, fy: number): number {
	if (fy <= 0) {
		return 100;
	}
	if (fy >= 1 && fx <= 0) {
		return 0;
	}
	const row = Math.min(
		VOLUME_ROWS - 1,
		Math.max(0, Math.floor((1 - fy) * VOLUME_ROWS)),
	);
	const col = Math.min(
		VOLUME_COLS - 1,
		Math.max(0, Math.floor(fx * VOLUME_COLS)),
	);
	return clampVolume(((row * VOLUME_COLS + col + 1) / VOLUME_DOTS) * 100);
}
