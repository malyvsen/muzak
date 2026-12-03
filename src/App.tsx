import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
	CSSProperties,
	KeyboardEvent as ReactKeyboardEvent,
	MouseEvent as ReactMouseEvent,
	PointerEvent as ReactPointerEvent,
} from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Engine } from "./audio/engine";
import { type GenreId, genreById, genres, neighborGenre } from "./audio/genres";
import {
	createVisualState,
	drawRing,
	updateVisuals,
	type VisualState,
} from "./visualizer";
import {
	clampVolume,
	litDotCount,
	VOLUME_COLS,
	VOLUME_DOTS,
	VOLUME_ROWS,
	volumeFromFractions,
	volumeStep,
} from "./volume";

export function App() {
	const engine = useMemo(() => new Engine(), []);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const orbRef = useRef<HTMLDivElement | null>(null);
	const vizRef = useRef<VisualState | null>(null);

	const [genreId, setGenreId] = useState<GenreId>(() => engine.getGenreId());
	const [playing, setPlaying] = useState(false);
	const [volume, setVolumeState] = useState(70);
	const [elapsed, setElapsed] = useState(0);
	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [liveTempo, setLiveTempo] = useState<number>(() => engine.getTempo());

	const genre = genreById(genreId);

	useEffect(() => {
		if (vizRef.current === null) {
			vizRef.current = createVisualState();
		}
		const viz = vizRef.current;
		const canvas = canvasRef.current;
		const orb = orbRef.current;
		const ctx = canvas?.getContext("2d") ?? null;
		let frame = 0;
		const render = () => {
			frame = window.requestAnimationFrame(render);
			const analysers = engine.getAnalyser();
			const spectrum = analysers?.fft.getValue() ?? null;
			const samples = analysers?.waveform.getValue() ?? null;
			updateVisuals(
				viz,
				spectrum instanceof Float32Array ? spectrum : null,
				samples instanceof Float32Array ? samples : null,
				engine.getSampleRate(),
			);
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
		const next = neighborGenre(genreId, delta);
		setGenreId(next.id);
		void engine.setGenre(next.id).then(() => {
			setLiveTempo(engine.getTempo());
		});
	};

	const togglePlay = () => {
		if (playing) {
			engine.stop();
			setPlaying(false);
			setLiveTempo(engine.getTempo());
			return;
		}
		void startPlayback();
	};

	const startPlayback = async () => {
		setLoading(true);
		setLoadError(null);
		try {
			await engine.start();
			setLiveTempo(engine.getTempo());
			setPlaying(true);
		} catch (error: unknown) {
			setLoadError(
				error instanceof Error ? error.message : "Failed to load samples",
			);
		} finally {
			setLoading(false);
		}
	};

	const changeVolume = (value: number) => {
		setVolumeState(value);
		engine.setVolume(value);
	};

	const closeWindow = () => {
		void getCurrentWindow()
			.close()
			.catch((error: unknown) => warnWindow("close window", error));
	};

	const dragWindow = (event: ReactMouseEvent<HTMLDivElement>) => {
		if (
			event.target instanceof HTMLElement &&
			event.target.closest("button, input, [role='slider']") !== null
		) {
			return;
		}
		void getCurrentWindow()
			.startDragging()
			.catch((error: unknown) => warnWindow("start dragging", error));
	};

	const palette = {
		"--orb-a": genre.palette.orbA,
		"--orb-b": genre.palette.orbB,
		"--orb-c": genre.palette.orbC,
	} as CSSProperties;

	return (
		<div className={playing ? "stage" : "stage paused"}>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: window-drag region; controls stay natively interactive */}
			<div className="device" onMouseDown={dragWindow} style={palette}>
				<div className="display">
					<div className="pixels" aria-hidden="true">
						{genres.map((candidate) => (
							<i
								key={candidate.id}
								className={
									playing && candidate.id === genreId ? "on" : undefined
								}
							/>
						))}
					</div>
					<div className="catalog">{genre.catalog}</div>
					<div className="viz">
						<canvas ref={canvasRef} width={500} height={500} />
						<div ref={orbRef} className="orb" aria-hidden="true" />
					</div>
					<div className="genre-name">{genre.name}</div>
					<div className="genre-sub">{`${genre.id.toUpperCase()} · ${Math.round(liveTempo)} BPM`}</div>
					<div className="clock">{formatClock(elapsed)}</div>
				</div>
				<div className="rail">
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
					<div className="master-wrap">
						<VolumeMatrix onChange={changeVolume} volume={volume} />
					</div>
					<button
						className="play"
						disabled={loading}
						onClick={togglePlay}
						title={playing ? "Stop" : "Play"}
						type="button"
					>
						{loading ? "…" : playing ? "❚❚" : "▶"}
					</button>
					{loadError !== null && (
						<small className="load-error" role="alert">
							Samples failed to load: {loadError}
						</small>
					)}
					<button
						aria-label="Close"
						className="close"
						onClick={closeWindow}
						title="Close"
						type="button"
					>
						×
					</button>
				</div>
			</div>
		</div>
	);
}

type VolumeMatrixProps = {
	volume: number;
	onChange: (value: number) => void;
};

function VolumeMatrix({ volume, onChange }: VolumeMatrixProps) {
	const dragging = useRef(false);
	const lit = litDotCount(volume);
	const step = volumeStep();
	const dots = Array.from({ length: VOLUME_DOTS }, (_, index) => {
		const row = VOLUME_ROWS - 1 - Math.floor(index / VOLUME_COLS);
		const col = index % VOLUME_COLS;
		const pos = row * VOLUME_COLS + col;
		return (
			<i
				aria-hidden="true"
				className={pos < lit ? "lit" : undefined}
				data-pos={pos}
				key={pos}
			/>
		);
	});

	const setFromClient = (
		element: HTMLDivElement,
		clientX: number,
		clientY: number,
	) => {
		const rect = element.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) {
			return;
		}
		onChange(
			volumeFromFractions(
				(clientX - rect.left) / rect.width,
				(clientY - rect.top) / rect.height,
			),
		);
	};

	const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
		if (event.key === "ArrowUp" || event.key === "ArrowRight") {
			event.preventDefault();
			onChange(clampVolume(volume + step));
		} else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
			event.preventDefault();
			onChange(clampVolume(volume - step));
		} else if (event.key === "Home") {
			event.preventDefault();
			onChange(0);
		} else if (event.key === "End") {
			event.preventDefault();
			onChange(100);
		}
	};

	return (
		<div
			aria-label="Master volume"
			aria-orientation="vertical"
			aria-valuemax={100}
			aria-valuemin={0}
			aria-valuenow={volume}
			className="matrix"
			onKeyDown={handleKeyDown}
			onPointerCancel={() => {
				dragging.current = false;
			}}
			onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
				dragging.current = true;
				event.currentTarget.setPointerCapture(event.pointerId);
				setFromClient(event.currentTarget, event.clientX, event.clientY);
			}}
			onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
				if (!dragging.current) {
					return;
				}
				setFromClient(event.currentTarget, event.clientX, event.clientY);
			}}
			onPointerUp={() => {
				dragging.current = false;
			}}
			role="slider"
			tabIndex={0}
		>
			{dots}
		</div>
	);
}

function warnWindow(action: string, error: unknown): void {
	console.warn(`Failed to ${action}:`, error);
}

function formatClock(totalSeconds: number): string {
	const minutes = Math.floor(totalSeconds / 60)
		.toString()
		.padStart(2, "0");
	const seconds = (totalSeconds % 60).toString().padStart(2, "0");
	return `${minutes}:${seconds}`;
}
