"use client";

import { useMemo, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
	CheckCircle2,
	CloudDownload,
	Film,
	Image as ImageIcon,
	Loader2,
	Search,
	Sparkles,
	UploadCloud,
	User,
} from "lucide-react";
import {
	formatFrameToTimecode,
	type AvatarLayout,
	type EpisodeBeatDTO,
	type EpisodeDTO,
	type KenBurnsMotion,
	type VisualSource,
} from "@/types/episode";
import { CopyButton } from "./CopyButton";

interface TabVisualWorkbenchProps {
	episode: EpisodeDTO;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
}

type BeatFilter = "ALL" | "ARCHIVAL" | "AVATAR" | "FLOW" | "MISSING";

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
	const [searchingBeat, setSearchingBeat] = useState<number | null>(null);
	const [mirroringBeat, setMirroringBeat] = useState<number | null>(null);
	const [uploadingBeat, setUploadingBeat] = useState<number | null>(null);
	const [customQueries, setCustomQueries] = useState<Record<number, string>>(
		{},
	);
	const [lowerThirdDrafts, setLowerThirdDrafts] = useState<
		Record<number, string>
	>({});
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const sortedBeats = useMemo(
		() => [...episode.beats].sort((a, b) => a.beatIndex - b.beatIndex),
		[episode.beats],
	);

	const filterCounts = useMemo(
		() => ({
			ALL: sortedBeats.length,
			ARCHIVAL: sortedBeats.filter(
				(b) =>
					b.visualSource === "ARCHIVAL_IMAGE" ||
					b.visualSource === "ARCHIVAL_VIDEO",
			).length,
			AVATAR: sortedBeats.filter((b) => b.visualSource === "AVATAR").length,
			FLOW: sortedBeats.filter((b) => b.visualSource === "GOOGLE_FLOW_HERO")
				.length,
			MISSING: sortedBeats.filter(isMissingAsset).length,
		}),
		[sortedBeats],
	);

	const visibleBeats = useMemo(() => {
		return sortedBeats.filter((beat) => {
			if (filter === "ALL") return true;
			if (filter === "ARCHIVAL") {
				return (
					beat.visualSource === "ARCHIVAL_IMAGE" ||
					beat.visualSource === "ARCHIVAL_VIDEO"
				);
			}
			if (filter === "AVATAR") return beat.visualSource === "AVATAR";
			if (filter === "FLOW") return beat.visualSource === "GOOGLE_FLOW_HERO";
			return isMissingAsset(beat);
		});
	}, [sortedBeats, filter]);

	async function patchBeat(
		beatIndex: number,
		fields: Partial<EpisodeBeatDTO>,
	): Promise<EpisodeDTO | null> {
		setError(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					beatUpdate: {
						beatIndex,
						...fields,
					},
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to update beat");
			}
			onEpisodeUpdated(data.episode);
			return data.episode;
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to update beat");
			return null;
		}
	}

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
				`Fetched ${data.totalCandidates ?? 0} archival candidates across ${data.fetchedCount ?? 0} beats.`,
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Archival fetch failed");
		} finally {
			setBulkFetching(false);
		}
	}

	async function handleSingleBeatSearch(beatIndex: number) {
		const query = customQueries[beatIndex]?.trim();
		setSearchingBeat(beatIndex);
		setError(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/fetch-archival`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					beatIndex,
					customQuery: query || undefined,
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Custom archival search failed");
			}
			onEpisodeUpdated(data.episode);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Custom archival search failed",
			);
		} finally {
			setSearchingBeat(null);
		}
	}

	async function handleMirrorAsset(beatIndex: number, sourceUrl: string) {
		setMirroringBeat(beatIndex);
		setError(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/mirror-asset`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ beatIndex, sourceUrl }),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to cache asset in Vercel Blob");
			}
			onEpisodeUpdated(data.episode);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to cache asset in Blob",
			);
		} finally {
			setMirroringBeat(null);
		}
	}

	async function handleSelectArchivalCandidate(
		beatIndex: number,
		candidateUrl: string,
	) {
		// 1. Save selectedAssetUrl immediately (and clear stale cachedBlobUrl)
		const updated = await patchBeat(beatIndex, {
			selectedAssetUrl: candidateUrl,
			cachedBlobUrl: null,
		});
		// 2. Mirror to Vercel Blob in background for Pixabay 24h expiry & render reliability
		if (updated) {
			void handleMirrorAsset(beatIndex, candidateUrl);
		}
	}

	async function handleFlowFileUpload(beatIndex: number, file: File) {
		setUploadingBeat(beatIndex);
		setError(null);
		setNotice(null);
		try {
			const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
			const pathname = `episodes/${episode._id}/flow-beat-${beatIndex}-${safeName}`;

			const blob = await upload(pathname, file, {
				access: "public",
				handleUploadUrl: "/api/upload",
				multipart: true,
				clientPayload: JSON.stringify({
					episodeId: episode._id,
					beatIndex,
					kind: "google-flow-hero",
				}),
			});

			await patchBeat(beatIndex, {
				selectedAssetUrl: blob.url,
				cachedBlobUrl: blob.url,
			});
			setNotice(`Uploaded Google Flow hero clip for Beat #${beatIndex}.`);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Direct Blob upload failed",
			);
		} finally {
			setUploadingBeat(null);
		}
	}

	return (
		<div className="space-y-5">
			{/* Top Toolbar */}
			<div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-900/75 p-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex flex-wrap items-center gap-1.5">
					{(
						[
							["ALL", "All Beats"],
							["ARCHIVAL", "Archival"],
							["AVATAR", "Avatar"],
							["FLOW", "Google Flow Hero"],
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

				<button
					type="button"
					onClick={() => void handleBulkFetchArchival()}
					disabled={bulkFetching || filterCounts.ARCHIVAL === 0}
					className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
				>
					{bulkFetching ? (
						<Loader2 className="h-3.5 w-3.5 animate-spin" />
					) : (
						<Search className="h-3.5 w-3.5" />
					)}
					{bulkFetching
						? "Fetching Archival Media..."
						: "Auto-Fetch All Archival Beats"}
				</button>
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
					{visibleBeats.map((beat) => {
						const isArchival =
							beat.visualSource === "ARCHIVAL_IMAGE" ||
							beat.visualSource === "ARCHIVAL_VIDEO";
						const isFlow = beat.visualSource === "GOOGLE_FLOW_HERO";
						const lowerThirdVal =
							lowerThirdDrafts[beat.beatIndex] ?? beat.lowerThirdText ?? "";
						const customQueryVal =
							customQueries[beat.beatIndex] ??
							beat.archivalSearch?.primaryQuery ??
							"";

						return (
							<div
								key={beat.beatIndex}
								className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5"
							>
								{/* Beat Header */}
								<div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
									<div className="flex flex-wrap items-center gap-2">
										<span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
											#{beat.beatIndex}
										</span>
										<span className="text-xs font-semibold text-zinc-100">
											{beat.sectionName}
										</span>
										<span className="rounded bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
											{formatFrameToTimecode(beat.startFrame)} –{" "}
											{formatFrameToTimecode(beat.endFrame)}
										</span>
										<span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px] text-zinc-400">
											{beat.mood}
										</span>
										{beat.sfxCue ? (
											<span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 text-[11px] text-violet-300">
												SFX: {beat.sfxCue}
											</span>
										) : null}
									</div>

									<div className="flex items-center gap-2 text-[11px]">
										{beat.visualSource === "AVATAR" ? (
											<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
												<User className="h-3 w-3" />
												Host Avatar
											</span>
										) : beat.cachedBlobUrl ? (
											<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
												<CheckCircle2 className="h-3 w-3" />
												Cached in Blob
											</span>
										) : beat.selectedAssetUrl ? (
											<button
												type="button"
												onClick={() =>
													void handleMirrorAsset(
														beat.beatIndex,
														beat.selectedAssetUrl!,
													)
												}
												disabled={mirroringBeat === beat.beatIndex}
												className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-amber-300 transition hover:bg-amber-500/20"
											>
												{mirroringBeat === beat.beatIndex ? (
													<Loader2 className="h-3 w-3 animate-spin" />
												) : (
													<CloudDownload className="h-3 w-3" />
												)}
												Cache to Blob
											</button>
										) : (
											<span className="rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-0.5 text-red-300">
												Missing Asset
											</span>
										)}
									</div>
								</div>

								{/* Narration Quote */}
								<p className="mt-3 text-sm leading-relaxed text-zinc-200">
									&ldquo;{beat.narratorText}&rdquo;
								</p>

								{/* Inline Controls */}
								<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
									<label className="flex flex-col gap-1">
										<span className="text-[11px] text-zinc-500">
											Visual Source
										</span>
										<select
											value={beat.visualSource}
											onChange={(e) =>
												void patchBeat(beat.beatIndex, {
													visualSource: e.target.value as VisualSource,
												})
											}
											className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
										>
											<option value="AVATAR">AVATAR</option>
											<option value="ARCHIVAL_IMAGE">ARCHIVAL_IMAGE</option>
											<option value="ARCHIVAL_VIDEO">ARCHIVAL_VIDEO</option>
											<option value="GOOGLE_FLOW_HERO">GOOGLE_FLOW_HERO</option>
										</select>
									</label>

									<label className="flex flex-col gap-1">
										<span className="text-[11px] text-zinc-500">
											Avatar Layout
										</span>
										<select
											value={beat.avatarLayout}
											onChange={(e) =>
												void patchBeat(beat.beatIndex, {
													avatarLayout: e.target.value as AvatarLayout,
												})
											}
											className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
										>
											<option value="FULLSCREEN">FULLSCREEN</option>
											<option value="PIP_CORNER">PIP_CORNER</option>
											<option value="NONE">NONE</option>
										</select>
									</label>

									<label className="flex flex-col gap-1">
										<span className="text-[11px] text-zinc-500">
											Ken Burns Motion
										</span>
										<select
											value={beat.kenBurnsMotion}
											onChange={(e) =>
												void patchBeat(beat.beatIndex, {
													kenBurnsMotion: e.target.value as KenBurnsMotion,
												})
											}
											className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
										>
											<option value="SLOW_ZOOM_IN">SLOW_ZOOM_IN</option>
											<option value="SLOW_ZOOM_OUT">SLOW_ZOOM_OUT</option>
											<option value="PAN_LEFT">PAN_LEFT</option>
											<option value="PAN_RIGHT">PAN_RIGHT</option>
											<option value="STATIC">STATIC</option>
										</select>
									</label>

									<label className="flex flex-col gap-1">
										<span className="text-[11px] text-zinc-500">
											Lower-Third Citation
										</span>
										<input
											type="text"
											value={lowerThirdVal}
											onChange={(e) =>
												setLowerThirdDrafts((prev) => ({
													...prev,
													[beat.beatIndex]: e.target.value,
												}))
											}
											onBlur={() => {
												const trimmed = lowerThirdVal.trim();
												if (trimmed !== (beat.lowerThirdText ?? "")) {
													void patchBeat(beat.beatIndex, {
														lowerThirdText: trimmed || null,
													});
												}
											}}
											placeholder="e.g., CIA Memo · April 1953"
											className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
										/>
									</label>
								</div>

								{/* Archival Candidate Gallery & Custom Search */}
								{isArchival ? (
									<div className="mt-4 space-y-3 border-t border-zinc-800/80 pt-4">
										<div className="flex flex-col gap-2 sm:flex-row sm:items-center">
											<input
												type="text"
												value={customQueryVal}
												onChange={(e) =>
													setCustomQueries((prev) => ({
														...prev,
														[beat.beatIndex]: e.target.value,
													}))
												}
												placeholder="Custom archival search query..."
												className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
											/>
											<button
												type="button"
												onClick={() =>
													void handleSingleBeatSearch(beat.beatIndex)
												}
												disabled={searchingBeat === beat.beatIndex}
												className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
											>
												{searchingBeat === beat.beatIndex ? (
													<Loader2 className="h-3.5 w-3.5 animate-spin" />
												) : (
													<Search className="h-3.5 w-3.5" />
												)}
												Re-Search Beat
											</button>
										</div>

										{beat.candidates.length > 0 ? (
											<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
												{beat.candidates.map((cand) => {
													const isSelected =
														beat.selectedAssetUrl === cand.url;
													return (
														<button
															key={cand.url}
															type="button"
															onClick={() =>
																void handleSelectArchivalCandidate(
																	beat.beatIndex,
																	cand.url,
																)
															}
															className={`group overflow-hidden rounded-lg border text-left transition ${
																isSelected
																	? "border-amber-500 ring-1 ring-amber-500/60 bg-amber-500/10"
																	: "border-zinc-800 bg-zinc-950/70 hover:border-zinc-600"
															}`}
														>
															<div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
																{cand.thumbnailUrl ||
																cand.mediaType === "image" ? (
																	// eslint-disable-next-line @next/next/no-img-element
																	<img
																		src={cand.thumbnailUrl || cand.url}
																		alt={cand.title}
																		loading="lazy"
																		className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
																	/>
																) : (
																	<div className="flex h-full items-center justify-center text-zinc-600">
																		<Film className="h-6 w-6" />
																	</div>
																)}
																<span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200">
																	{cand.sourceRepo}
																</span>
																<span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] uppercase text-zinc-300">
																	{cand.mediaType === "video" ? (
																		<Film className="inline h-2.5 w-2.5" />
																	) : (
																		<ImageIcon className="inline h-2.5 w-2.5" />
																	)}{" "}
																	{cand.mediaType}
																</span>
															</div>
															<div className="p-2">
																<p className="line-clamp-1 text-[11px] font-medium text-zinc-200">
																	{cand.title}
																</p>
																<p className="mt-0.5 line-clamp-1 text-[10px] text-zinc-500">
																	{cand.attribution}
																</p>
															</div>
														</button>
													);
												})}
											</div>
										) : (
											<p className="text-xs text-zinc-500">
												No archival candidates fetched yet. Click
												&ldquo;Auto-Fetch All Archival Beats&rdquo; or
												&ldquo;Re-Search Beat&rdquo;.
											</p>
										)}
									</div>
								) : null}

								{/* Google Flow Hero Prompts & Direct Blob Uploader */}
								{isFlow ? (
									<div className="mt-4 space-y-3 border-t border-amber-500/20 pt-4">
										<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
											<div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3">
												<div className="flex items-center justify-between">
													<span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
														<Sparkles className="h-3 w-3" />
														Google Flow Image Prompt
													</span>
													<CopyButton
														text={beat.googleFlow?.imagePrompt ?? ""}
														label="Copy Prompt"
													/>
												</div>
												<p className="mt-2 text-xs leading-relaxed text-zinc-300">
													{beat.googleFlow?.imagePrompt ??
														"No image prompt defined."}
												</p>
											</div>

											<div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3">
												<div className="flex items-center justify-between">
													<span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
														<Film className="h-3 w-3" />
														Google Flow Animation Prompt
													</span>
													<CopyButton
														text={beat.googleFlow?.animationPrompt ?? ""}
														label="Copy Motion"
													/>
												</div>
												<p className="mt-2 text-xs leading-relaxed text-zinc-300">
													{beat.googleFlow?.animationPrompt ??
														"No animation prompt defined."}
												</p>
											</div>
										</div>

										<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
											<label
												onDragOver={(e) => e.preventDefault()}
												onDrop={(e) => {
													e.preventDefault();
													const dropped = e.dataTransfer.files?.[0];
													if (dropped) {
														void handleFlowFileUpload(beat.beatIndex, dropped);
													}
												}}
												className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-6 text-center transition hover:border-amber-400 hover:bg-amber-500/10"
											>
												{uploadingBeat === beat.beatIndex ? (
													<>
														<Loader2 className="h-6 w-6 animate-spin text-amber-400" />
														<span className="mt-2 text-xs font-medium text-amber-200">
															Uploading directly to Vercel Blob...
														</span>
													</>
												) : (
													<>
														<UploadCloud className="h-6 w-6 text-amber-400" />
														<span className="mt-2 text-xs font-medium text-zinc-200">
															Drop Google Flow `.mp4` here or click to upload
														</span>
														<span className="mt-0.5 text-[11px] text-zinc-500">
															Direct browser → Vercel Blob upload (up to 250 MB)
														</span>
													</>
												)}
												<input
													type="file"
													accept="video/mp4,video/webm"
													className="hidden"
													disabled={uploadingBeat === beat.beatIndex}
													onChange={(e) => {
														const file = e.target.files?.[0];
														if (file) {
															void handleFlowFileUpload(beat.beatIndex, file);
														}
													}}
												/>
											</label>

											{beat.cachedBlobUrl ?? beat.selectedAssetUrl ? (
												<video
													src={
														beat.cachedBlobUrl ?? beat.selectedAssetUrl ?? ""
													}
													controls
													muted
													className="aspect-video w-full rounded-xl border border-zinc-800 bg-black"
												/>
											) : (
												<div className="flex aspect-video items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/60 text-xs text-zinc-500">
													No hero clip uploaded yet
												</div>
											)}
										</div>
									</div>
								) : null}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
