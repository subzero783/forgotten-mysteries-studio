"use client";

import { useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { AlertTriangle, Film, Play, Sparkles, User } from "lucide-react";
import {
	buildDocumentaryPropsFromEpisode,
	calculateDocumentaryDurationInFrames,
	DOCUMENTARY_FPS,
	DOCUMENTARY_HEIGHT,
	DOCUMENTARY_WIDTH,
	type DocumentaryProps,
} from "@/lib/validation/render";
import { DocumentaryComposition } from "@/remotion/DocumentaryComposition";
import {
	formatFrameToTimecode,
	type EpisodeDTO,
} from "@/types/episode";

interface TabLivePreviewProps {
	episode: EpisodeDTO;
}

export function TabLivePreview({ episode }: TabLivePreviewProps) {
	const playerRef = useRef<PlayerRef>(null);
	const [activeBeatIndex, setActiveBeatIndex] = useState<number>(0);

	const previewState = useMemo((): {
		ready: boolean;
		reason: string | null;
		props: DocumentaryProps | null;
		durationInFrames: number;
	} => {
		if (!episode.heygen.blobUrl) {
			return {
				ready: false,
				reason:
					"HeyGen avatar video is not mirrored to Vercel Blob yet. Complete Tab 2 (HeyGen & Sync) first.",
				props: null,
				durationInFrames: 0,
			};
		}

		if (episode.beats.length === 0) {
			return {
				ready: false,
				reason:
					"No Step 4 visual beats generated yet. Complete Tab 1 (Script & Prompts) first.",
				props: null,
				durationInFrames: 0,
			};
		}

		const hasAlignedFrames = episode.beats.every(
			(b) => b.endFrame > b.startFrame,
		);
		if (!hasAlignedFrames) {
			return {
				ready: false,
				reason:
					"Beats are not aligned to 30fps timestamps yet. Run Deepgram Transcription & Alignment in Tab 2 first.",
				props: null,
				durationInFrames: 0,
			};
		}

		try {
			const props = buildDocumentaryPropsFromEpisode(episode);
			const durationInFrames = calculateDocumentaryDurationInFrames(props);
			return {
				ready: true,
				reason: null,
				props,
				durationInFrames,
			};
		} catch (err) {
			return {
				ready: false,
				reason:
					err instanceof Error
						? err.message
						: "Unable to build documentary preview props.",
				props: null,
				durationInFrames: 0,
			};
		}
	}, [episode]);

	const sortedBeats = useMemo(
		() => [...episode.beats].sort((a, b) => a.beatIndex - b.beatIndex),
		[episode.beats],
	);

	function jumpToBeat(beatIndex: number, startFrame: number) {
		setActiveBeatIndex(beatIndex);
		playerRef.current?.seekTo(startFrame);
	}

	if (!previewState.ready || !previewState.props) {
		return (
			<div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/50 px-6 py-16 text-center">
				<span className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
					<AlertTriangle className="h-5 w-5" />
				</span>
				<h3 className="mt-4 text-sm font-semibold text-zinc-100">
					Live Player Preview Not Ready Yet
				</h3>
				<p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
					{previewState.reason}
				</p>
			</div>
		);
	}

	return (
		<div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
			{/* Left: Responsive 16:9 Remotion Player */}
			<div className="space-y-3 lg:col-span-8">
				<div className="overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-2xl">
					<Player
						ref={playerRef}
						component={DocumentaryComposition}
						inputProps={previewState.props}
						durationInFrames={previewState.durationInFrames}
						fps={DOCUMENTARY_FPS}
						compositionWidth={DOCUMENTARY_WIDTH}
						compositionHeight={DOCUMENTARY_HEIGHT}
						style={{ width: "100%", aspectRatio: "16 / 9" }}
						controls
						acknowledgeRemotionLicense
					/>
				</div>

				<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/75 px-4 py-2.5 text-xs text-zinc-400">
					<span>
						1920×1080 · 30fps ·{" "}
						<strong className="text-zinc-200">
							{previewState.durationInFrames.toLocaleString()} frames
						</strong>{" "}
						({formatFrameToTimecode(previewState.durationInFrames)})
					</span>
					<span className="text-[11px] text-zinc-500">
						Live preview updates automatically when you swap archival media or
						Ken Burns motions in Tab 3.
					</span>
				</div>
			</div>

			{/* Right: Clickable Beat-Jump Scrubber */}
			<div className="flex max-h-[600px] flex-col rounded-xl border border-zinc-800 bg-zinc-900/75 lg:col-span-4">
				<div className="border-b border-zinc-800 px-4 py-3">
					<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">
						Beat Timeline Scrubber ({sortedBeats.length})
					</h3>
					<p className="mt-0.5 text-[11px] text-zinc-500">
						Click any beat to jump directly to its exact startFrame.
					</p>
				</div>

				<div className="flex-1 divide-y divide-zinc-800/70 overflow-y-auto">
					{sortedBeats.map((beat) => {
						const isActive = activeBeatIndex === beat.beatIndex;
						return (
							<button
								key={beat.beatIndex}
								type="button"
								onClick={() => jumpToBeat(beat.beatIndex, beat.startFrame)}
								className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition ${
									isActive
										? "bg-amber-500/15 text-amber-100"
										: "hover:bg-zinc-800/70"
								}`}
							>
								<span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-800 font-mono text-[10px] text-amber-300">
									{isActive ? <Play className="h-2.5 w-2.5" /> : beat.beatIndex}
								</span>
								<div className="min-w-0 flex-1">
									<div className="flex items-center justify-between gap-2">
										<span className="truncate text-xs font-medium text-zinc-200">
											{beat.sectionName}
										</span>
										<span className="shrink-0 font-mono text-[10px] text-zinc-500">
											{formatFrameToTimecode(beat.startFrame)}
										</span>
									</div>
									<p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400">
										{beat.narratorText}
									</p>
									<div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500">
										{beat.visualSource === "AVATAR" ? (
											<User className="h-2.5 w-2.5 text-emerald-400" />
										) : beat.visualSource === "GOOGLE_FLOW_HERO" ? (
											<Sparkles className="h-2.5 w-2.5 text-amber-400" />
										) : (
											<Film className="h-2.5 w-2.5 text-sky-400" />
										)}
										<span>{beat.visualSource}</span>
										<span>·</span>
										<span>{beat.avatarLayout}</span>
									</div>
								</div>
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}
