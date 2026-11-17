import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { Engine } from "./audio/engine";
import { type Genre, genres } from "./audio/genres";

const SUZHOU = ["〇", "〡", "〢", "〣", "〤", "〥", "〦", "〧", "〨", "〩"];

function toSuzhou(value: number): string {
	return String(value)
		.split("")
		.map((digit) => SUZHOU[Number(digit)])
		.join("");
}

function genreAt(index: number): Genre {
	const genre =
		genres[((index % genres.length) + genres.length) % genres.length];
	if (genre === undefined) {
		throw new Error(`Genre index out of range: ${index}`);
	}
	return genre;
}

function formatClock(totalSeconds: number): string {
	const minutes = Math.floor(totalSeconds / 60)
		.toString()
		.padStart(2, "0");
	const seconds = (totalSeconds % 60).toString().padStart(2, "0");
	return `${minutes}:${seconds}`;
}

const RING_BARS = 96;
const REST_BAR = 6;
const BAR_SPAN = 44;

interface VizLevels {
	bars: number[];
	blur: number;
	brightness: number;
	hue: number;
	saturate: number;
	scale: number;
}

function freshViz(): VizLevels {
	return {
		bars: new Array<number>(RING_BARS).fill(0),
		blur: 18,
		brightness: 0.8,
		hue: 0,
		saturate: 0.7,
		scale: 1,
	};
}

function approach(current: number, target: number): number {
	return current + (target - current) * 0.25;
}

function barLevels(spectrum: Float32Array): number[] {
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

function waveformRms(samples: Float32Array): number {
	let sum = 0;
	for (const sample of samples) {
		sum += sample * sample;
	}
	return Math.sqrt(sum / samples.length);
}

function spectralCentroid(levels: number[]): number {
	let weighted = 0;
	let total = 0;
	for (const [index, level] of levels.entries()) {
		weighted += index * level;
		total += level;
	}
	return total <= 0 ? 0 : weighted / total / (levels.length - 1);
}

function drawRing(
	ctx: CanvasRenderingContext2D,
	size: number,
	levels: number[],
): void {
	const center = size / 2;
	ctx.clearRect(0, 0, size, size);
	ctx.strokeStyle = "rgba(232, 230, 225, 0.18)";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.arc(center, center, 154, 0, Math.PI * 2);
	ctx.stroke();
	ctx.strokeStyle = "rgba(232, 230, 225, 0.6)";
	ctx.lineCap = "round";
	for (const [index, level] of levels.entries()) {
		const angle = (index / levels.length) * Math.PI * 2 - Math.PI / 2;
		const inner = 168;
		const tip = inner + REST_BAR + level * BAR_SPAN;
		const x1 = center + Math.cos(angle) * inner;
		const y1 = center + Math.sin(angle) * inner;
		const x2 = center + Math.cos(angle) * tip;
		const y2 = center + Math.sin(angle) * tip;
		ctx.lineWidth = index % 8 === 0 ? 5 : 3;
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}
}

export function App() {
	const engineRef = useRef<Engine | null>(null);
	if (engineRef.current === null) {
		engineRef.current = new Engine();
	}
	const engine = engineRef.current;
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const orbRef = useRef<HTMLDivElement | null>(null);
	const smoothRef = useRef<VizLevels | null>(null);

	const [genreIndex, setGenreIndex] = useState(2);
	const [playing, setPlaying] = useState(false);
	const [volume, setVolumeState] = useState(70);
	const [elapsed, setElapsed] = useState(0);

	const playingRef = useRef(false);

	const genre = genreAt(genreIndex);

	useEffect(() => {
		playingRef.current = playing;
	}, [playing]);

	useEffect(() => {
		if (smoothRef.current === null) {
			smoothRef.current = freshViz();
		}
		const viz = smoothRef.current;
		const canvas = canvasRef.current;
		const orb = orbRef.current;
		const ctx = canvas?.getContext("2d") ?? null;
		let frame = 0;
		const render = () => {
			frame = window.requestAnimationFrame(render);
			const analysers = engine.getAnalyser();
			const spectrum =
				playingRef.current && analysers !== null
					? analysers.fft.getValue()
					: null;
			const samples =
				playingRef.current && analysers !== null
					? analysers.waveform.getValue()
					: null;
			if (spectrum instanceof Float32Array && samples instanceof Float32Array) {
				const levels = barLevels(spectrum);
				const energy = waveformRms(samples);
				const center = spectralCentroid(levels);
				for (let i = 0; i < RING_BARS; i += 1) {
					viz.bars[i] = approach(viz.bars[i] ?? 0, levels[i] ?? 0);
				}
				viz.scale = approach(viz.scale, 1 + Math.min(energy * 1.2, 0.12));
				viz.blur = approach(viz.blur, 18 - Math.min(energy * 40, 8));
				viz.saturate = approach(viz.saturate, 0.8 + center * 0.5);
				viz.brightness = approach(
					viz.brightness,
					0.85 + Math.min(energy * 2, 0.2),
				);
				viz.hue = approach(viz.hue, (center - 0.5) * 30);
			} else {
				for (let i = 0; i < RING_BARS; i += 1) {
					viz.bars[i] = approach(viz.bars[i] ?? 0, 0);
				}
				viz.scale = approach(viz.scale, 1);
				viz.blur = approach(viz.blur, 18);
				viz.saturate = approach(viz.saturate, 0.7);
				viz.brightness = approach(viz.brightness, 0.8);
				viz.hue = approach(viz.hue, 0);
			}
			if (ctx !== null && canvas !== null) {
				drawRing(ctx, canvas.width, viz.bars);
			}
			if (orb !== null) {
				orb.style.transform = `scale(${viz.scale.toFixed(3)})`;
				orb.style.filter = `blur(${viz.blur.toFixed(1)}px) saturate(${viz.saturate.toFixed(2)}) brightness(${viz.brightness.toFixed(2)}) hue-rotate(${viz.hue.toFixed(1)}deg)`;
			}
		};
		frame = window.requestAnimationFrame(render);
		return () => {
			window.cancelAnimationFrame(frame);
		};
	}, [engine]);

	useEffect(() => {
		if (!playing) {
			return;
		}
		const timer = window.setInterval(() => {
			setElapsed((seconds) => seconds + 1);
		}, 1000);
		return () => {
			window.clearInterval(timer);
		};
	}, [playing]);

	const stepGenre = (delta: number) => {
		const next = (genreIndex + delta + genres.length) % genres.length;
		setGenreIndex(next);
		if (playing) {
			engine.setGenre(genreAt(next).id);
		}
	};

	const togglePlay = () => {
		if (playing) {
			engine.stop();
			setPlaying(false);
		} else {
			setPlaying(true);
			void engine.start(genre.id);
		}
	};

	const changeVolume = (value: number) => {
		setVolumeState(value);
		engine.setVolume(value);
	};

	const palette = {
		"--orb-a": genre.palette.a,
		"--orb-b": genre.palette.b,
		"--orb-c": genre.palette.c,
	} as CSSProperties;

	return (
		<div className={playing ? "stage" : "stage paused"}>
			<div className="device" style={palette}>
				<div className="display">
					<div className="pixels" aria-hidden="true">
						<i />
						<i />
						<i />
						<i />
						<i />
						<i className={playing ? "on" : undefined} />
						<i />
						<i />
					</div>
					<div className="catalog">{`${genre.catalog} · GENERATIVE`}</div>
					<div className="viz">
						<canvas ref={canvasRef} width={500} height={500} />
						<div ref={orbRef} className="orb" aria-hidden="true" />
					</div>
					<div className="genre-name">{genre.name}</div>
					<div className="genre-sub">{genre.sub}</div>
					<div className="clock">{formatClock(elapsed)}</div>
				</div>
				<div className="rail">
					<small>ジャンル</small>
					<div className="stepper">
						<button
							type="button"
							onClick={() => stepGenre(-1)}
							title="Previous genre"
						>
							∧
						</button>
						<button
							type="button"
							onClick={() => stepGenre(1)}
							title="Next genre"
						>
							∨
						</button>
					</div>
					<small>マスター</small>
					<input
						aria-label="Master volume"
						className="master"
						max={100}
						min={0}
						onChange={(event) => changeVolume(Number(event.target.value))}
						type="range"
						value={volume}
					/>
					<div className="volread">{toSuzhou(volume)}</div>
					<button
						className="play"
						onClick={togglePlay}
						title={playing ? "Stop" : "Play"}
						type="button"
					>
						{playing ? "❚❚" : "▶"}
					</button>
					<small>ムザーク</small>
				</div>
			</div>
		</div>
	);
}
