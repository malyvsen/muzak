const SWING_OFFSET = 1 / 6;

export function swingTime(time: number): number {
	const doubled = time * 2;
	const nearest = Math.round(doubled);
	if (Math.abs(doubled - nearest) > 1e-9) {
		return time;
	}
	return nearest % 2 === 1 ? time + SWING_OFFSET : time;
}
