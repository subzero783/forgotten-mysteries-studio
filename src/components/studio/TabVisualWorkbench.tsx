"use client";

import { useMemo, useState } from "react";
import {
	CheckCircle2,
	Loader2,
	PauseCircle,
	RotateCcw,
	Search,
} from "lucide-react";
import {
	resolveOverlayWindows,
	type ResolvedOverlayWindow,
} from "@/lib/validation/render";
import type { EpisodeBeatDTO, EpisodeDTO } from "@/types/episode";
import { BeatCard } from "./BeatCard";

interface TabVisualWorkbenchProps {
	episode: EpisodeDTO;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
}

type BeatFilter =
	| "ALL"
	| "AVATAR"
	| "ARCHIVAL"
	| "AI_FLOW"
	| "UPLOADED"
	| "MISSING";

function isMissingAsset(beat: EpisodeBeatDTO): boolean {
	if (beat.visualSource === "AVATAR") return false;
	return !(beat.cachedBlobUrl ?? beat.selectedAssetUrl);
}

export function TabVisualWorkbench({
	episode,
	onEpisodeUpdated,
}: TabVisualWorkbenchProps) {
	const [filter, setFilter] = useState<BeatFilter>("ALL");
	const [bulkFetching, setBulkFetching] = useState(false);
	const [bulkActionLoading, setBulkActionLoading] = useState<
		"SET_ALL_STATIC" | "RESET_ALL_AVATAR" | null
	>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const sortedBeats = useMemo(
		() => [...episode.beats].sort((a, b) => a.beatIndex - b.beatIndex),
		[episode.beats],
	);

	const overlayWindowMap = useMemo(() => {
		const totalFrames = sortedBeats.reduce(
			(maxEnd, b) => (b.endFrame > maxEnd ? b.endFrame : maxEnd),
			0,
		);
		const map = new Map<number, ResolvedOverlayWindow<EpisodeBeatDTO>>();
		if (totalFrames <= 0) return map;
		const resolved = resolveOverlayWindows(sortedBeats, totalFrames, 30, {
			includeWithoutAsset: true,
		});
		for (const win of resolved) {
			map.set(win.beatIndex, win);
		}
		return map;
	}, [sortedBeats]);

	const filterCounts = useMemo(
		() => ({
			ALL: sortedBeats.length,
			AVATAR: sortedBeats.filter((b) => b.visualSource === "AVATAR").length,
			ARCHIVAL: sortedBeats.filter(
				(b) =>
					b.visualSource === "ARCHIVAL_IMAGE" ||
					b.visualSource === "ARCHIVAL_VIDEO",
			).length,
			AI_FLOW: sortedBeats.filter(
				(b) =>
					b.visualSource === "AI_IMAGE" ||
					b.visualSource === "GOOGLE_FLOW_HERO",
			).length,
			UPLOADED: sortedBeats.filter((b) => b.visualSource === "UPLOADED_MEDIA")
				.length,
			MISSING: sortedBeats.filter(isMissingAsset).length,
		}),
		[sortedBeats],
	);

	const visibleBeats = useMemo(() => {
		return sortedBeats.filter((beat) => {
			if (filter === "ALL") return true;
			if (filter === "AVATAR") return beat.visualSource === "AVATAR";
			if (filter === "ARCHIVAL") {
				return (
					beat.visualSource === "ARCHIVAL_IMAGE" ||
					beat.visualSource === "ARCHIVAL_VIDEO"
				);
			}
			if (filter === "AI_FLOW") {
				return (
					beat.visualSource === "AI_IMAGE" ||
					beat.visualSource === "GOOGLE_FLOW_HERO"
				);
			}
			if (filter === "UPLOADED") return beat.visualSource === "UPLOADED_MEDIA";
			return isMissingAsset(beat);
		});
	}, [sortedBeats, filter]);

	async function handleBulkFetchArchival() {
		setBulkFetching(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/fetch-archival`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				fetchedCount?: number;
				totalCandidates?: number;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Archival fetch failed");
			}
			onEpisodeUpdated(data.episode);
			setNotice(
				`Fetched ${data.totalCandidates ?? 0} archival candidates (Wikimedia, LOC, Internet Archive) across ${data.fetchedCount ?? 0} beats.`,
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Archival fetch failed");
		} finally {
			setBulkFetching(false);
		}
	}

	async function handleBulkBeatAction(
		action: "SET_ALL_STATIC" | "RESET_ALL_AVATAR",
	) {
		if (action === "RESET_ALL_AVATAR") {
			const confirmed = window.confirm(
				"Reset ALL beats to Avatar Only (FULLSCREEN + STATIC)? Existing archival candidates stay saved, and you can build cutaways manually beat-by-beat.",
			);
			if (!confirmed) return;
		}

		setBulkActionLoading(action);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ bulkBeatAction: action }),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Bulk beat update failed");
			}
			onEpisodeUpdated(data.episode);
			setNotice(
				action === "SET_ALL_STATIC"
					? `Set all ${data.episode.beats.length} beats to STATIC motion.`
					: `Reset all ${data.episode.beats.length} beats to Avatar Only (clean slate).`,
			);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Bulk beat update failed",
			);
		} finally {
			setBulkActionLoading(null);
		}
	}

	return (
		<div className="space-y-5">
			{/* Top Producer Toolbar */}
			<div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex flex-wrap items-center gap-1.5">
						{(
							[
								["ALL", "All"],
								["AVATAR", "Avatar"],
								["ARCHIVAL", "Archival"],
								["AI_FLOW", "AI Image / Flow"],
								["UPLOADED", "Uploaded"],
								["MISSING", "Missing Asset"],
							] as const
						).map(([key, label]) => (
							<button
								key={key}
								type="button"
								onClick={() => setFilter(key)}
								className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
									filter === key
										? "border-amber-500/50 bg-amber-500/15 text-amber-300"
										: "border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
								}`}
							>
								{label}{" "}
								<span className="ml-1 text-[11px] opacity-70">
									{filterCounts[key]}
								</span>
							</button>
						))}
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => void handleBulkBeatAction("SET_ALL_STATIC")}
							disabled={bulkActionLoading !== null || sortedBeats.length === 0}
							className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
						>
							{bulkActionLoading === "SET_ALL_STATIC" ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<PauseCircle className="h-3.5 w-3.5" />
							)}
							Set All to Static
						</button>

						<button
							type="button"
							onClick={() => void handleBulkBeatAction("RESET_ALL_AVATAR")}
							disabled={bulkActionLoading !== null || sortedBeats.length === 0}
							className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:text-red-200 disabled:opacity-50"
						>
							{bulkActionLoading === "RESET_ALL_AVATAR" ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<RotateCcw className="h-3.5 w-3.5" />
							)}
							Reset All to Avatar Only
						</button>

						<button
							type="button"
							onClick={() => void handleBulkFetchArchival()}
							disabled={bulkFetching || filterCounts.ARCHIVAL === 0}
							className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
						>
							{bulkFetching ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Search className="h-3.5 w-3.5" />
							)}
							{bulkFetching ? "Fetching Archival..." : "Auto-Fetch Archival"}
						</button>
					</div>
				</div>
			</div>

			{error ? (
				<div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
					{error}
				</div>
			) : null}

			{notice ? (
				<div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
					<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
					<span>{notice}</span>
				</div>
			) : null}

			{visibleBeats.length === 0 ? (
				<div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-10 text-center text-xs text-zinc-400">
					{sortedBeats.length === 0
						? "No beats yet — run Steps 1→5 in Tab 1 first."
						: "No beats match the selected filter."}
				</div>
			) : (
				<div className="space-y-4">
					{visibleBeats.map((beat) => (
						<BeatCard
							key={beat.beatIndex}
							episodeId={episode._id}
							beat={beat}
							overlayWindow={overlayWindowMap.get(beat.beatIndex) ?? null}
							onEpisodeUpdated={onEpisodeUpdated}
							onError={(msg) => {
								setNotice(null);
								setError(msg);
							}}
							onNotice={(msg) => {
								setError(null);
								setNotice(msg);
							}}
						/>
					))}
				</div>
			)}
		</div>
	);
}
