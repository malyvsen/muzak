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

function paintRestRing(canvas: HTMLCanvasElement): void {
	const ctx = canvas.getContext("2d");
	if (ctx === null) {
		return;
	}
	const size = canvas.width;
	const center = size / 2;
	ctx.clearRect(0, 0, size, size);
	ctx.strokeStyle = "rgba(232, 230, 225, 0.18)";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.arc(center, center, 154, 0, Math.PI * 2);
	ctx.stroke();
	ctx.strokeStyle = "rgba(232, 230, 225, 0.35)";
	ctx.lineCap = "round";
	const bars = 96;
	for (let i = 0; i < bars; i += 1) {
		const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
		const inner = 168;
		const x1 = center + Math.cos(angle) * inner;
		const y1 = center + Math.sin(angle) * inner;
		const x2 = center + Math.cos(angle) * (inner + 6);
		const y2 = center + Math.sin(angle) * (inner + 6);
		ctx.lineWidth = i % 8 === 0 ? 5 : 3;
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

	const [genreIndex, setGenreIndex] = useState(2);
	const [playing, setPlaying] = useState(false);
	const [volume, setVolumeState] = useState(70);
	const [elapsed, setElapsed] = useState(0);

	const genre = genreAt(genreIndex);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (canvas !== null) {
			paintRestRing(canvas);
		}
	}, []);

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
						<div className="orb" aria-hidden="true" />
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
