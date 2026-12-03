export const VOLUME_COLS = 4;
export const VOLUME_ROWS = 10;
export const VOLUME_DOTS = VOLUME_COLS * VOLUME_ROWS;

export function litDotCount(volume: number): number {
	return Math.round((volume / 100) * VOLUME_DOTS);
}

export function volumeStep(): number {
	return Math.max(1, Math.round(100 / VOLUME_DOTS));
}

export function clampVolume(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

// fx runs 0 (left) to 1 (right), fy runs 0 (top) to 1 (bottom).
// Mirrors the mockup: vertical picks the row, horizontal the column
// within it, and the top edge always reads 100.
export function volumeFromFractions(fx: number, fy: number): number {
	const ry = Math.max(0, Math.min(VOLUME_ROWS, (1 - fy) * VOLUME_ROWS));
	const rx = Math.max(0, Math.min(VOLUME_COLS, fx * VOLUME_COLS));
	if (ry <= 0 && rx <= 0) {
		return 0;
	}
	if (ry >= VOLUME_ROWS) {
		return 100;
	}
	const row = Math.max(0, Math.min(VOLUME_ROWS - 1, Math.floor(ry)));
	const col = Math.max(0, Math.min(VOLUME_COLS - 1, Math.floor(rx)));
	return clampVolume(((row * VOLUME_COLS + col + 1) / VOLUME_DOTS) * 100);
}
