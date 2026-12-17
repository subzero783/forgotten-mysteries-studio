"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
	AlertTriangle,
	CheckCircle2,
	Download,
	Film,
	Loader2,
	PlaySquare,
	Rocket,
	Trash2,
} from "lucide-react";
import { validateEpisodeRenderReadiness } from "@/lib/validation/render";
import type { EpisodeDTO } from "@/types/episode";
import { CopyButton } from "./CopyButton";

interface TabRenderExportProps {
	episode: EpisodeDTO;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
}

export function TabRenderExport({
	episode,
	onEpisodeUpdated,
}: TabRenderExportProps) {
	const [startingRender, setStartingRender] = useState(false);
	const [deletingRender, setDeletingRender] = useState(false);
	const [rawStage, setRawStage] = useState<string>(
		episode.render.stage.toLowerCase(),
	);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const readiness = useMemo(
		() => validateEpisodeRenderReadiness(episode),
		[episode],
	);

	const isRendering =
		episode.render.stage === "STARTING" || episode.render.stage === "RENDERING";

	const pollProgress = useCallback(async () => {
		try {
			const res = await fetch(
				`/api/render/progress?episodeId=${encodeURIComponent(episode._id)}`,
				{ cache: "no-store" },
			);
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				rawStage?: string;
				error?: string;
			};
			if (!res.ok) {
				throw new Error(data.error || "Failed to poll render progress");
			}
			if (data.rawStage) {
				setRawStage(data.rawStage);
			}
			if (data.episode) {
				onEpisodeUpdated(data.episode);
			}
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to poll render progress",
			);
		}
	}, [episode._id, onEpisodeUpdated]);

	useEffect(() => {
		if (!isRendering) return;
		const timer = setInterval(() => {
			void pollProgress();
		}, 3000);
		return () => clearInterval(timer);
	}, [isRendering, pollProgress]);

	async function handleStartRender() {
		setStartingRender(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch("/api/render", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ episodeId: episode._id }),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				mirroredArchivalCount?: number;
				issues?: string[];
				error?: string;
			};
			if (!res.ok || !data.episode) {
				const detail = data.issues?.join(" ");
				throw new Error(detail || data.error || "Failed to start render");
			}
			onEpisodeUpdated(data.episode);
			setRawStage("starting");
			setNotice(
				`Detached Vercel Sandbox render started${data.mirroredArchivalCount ? ` (pre-flight mirrored ${data.mirroredArchivalCount} archival assets to Blob)` : ""}. Polling every 3 seconds...`,
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to start render");
		} finally {
			setStartingRender(false);
		}
	}

	async function handleDeleteOldRender() {
		const confirmed = window.confirm(
			"Delete the rendered MP4 export from Vercel Blob storage?",
		);
		if (!confirmed) return;

		setDeletingRender(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(
				`/api/render/progress?episodeId=${encodeURIComponent(episode._id)}`,
				{ method: "DELETE" },
			);
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to delete rendered export");
			}
			onEpisodeUpdated(data.episode);
			setNotice("Deleted old rendered MP4 from Vercel Blob.");
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to delete rendered export",
			);
		} finally {
			setDeletingRender(false);
		}
	}

	const metadata = episode.pipeline.step5Metadata;
	const commaTags = metadata ? metadata.tags.join(", ") : "";

	return (
		<div className="space-y-6">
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

			{/* Pre-Flight Checklist & Render Trigger */}
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
				<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5 lg:col-span-5">
					<h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
						<Rocket className="h-4 w-4 text-amber-400" />
						Pre-Flight Render Readiness
					</h2>
					<p className="mt-1 text-xs text-zinc-400">
						Verifies HeyGen Blob audio, contiguous 30fps alignment, and all
						required visual assets before spinning up a Vercel Sandbox.
					</p>

					<div className="mt-4 space-y-2">
						{readiness.ready ? (
							<div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-200">
								<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
								<span>All pre-flight checks passed — ready to render!</span>
							</div>
						) : (
							readiness.issues.map((issue, idx) => (
								<div
									key={idx}
									className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
								>
									<AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
									<span>{issue}</span>
								</div>
							))
						)}

						{readiness.uncachedArchivalBeatIndices.length > 0 ? (
							<p className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-400">
								Note: {readiness.uncachedArchivalBeatIndices.length} archival
								beat(s) will automatically mirror to Vercel Blob during
								pre-flight before rendering starts.
							</p>
						) : null}
					</div>

					{/* Render Action + Progress */}
					<div className="mt-5 space-y-3 border-t border-zinc-800 pt-4">
						<button
							type="button"
							onClick={() => void handleStartRender()}
							disabled={!readiness.ready || startingRender || isRendering}
							className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
						>
							{startingRender || isRendering ? (
								<Loader2 className="h-4 w-4 animate-spin" />
							) : (
								<Film className="h-4 w-4" />
							)}
							{startingRender
								? "Preparing Sandbox..."
								: isRendering
									? `Rendering (${episode.render.progress}%)...`
									: "Render Final 1080p MP4 on Vercel"}
						</button>

						{isRendering || episode.render.stage === "DONE" ? (
							<div className="space-y-1.5">
								<div className="flex items-center justify-between text-[11px]">
									<span className="uppercase tracking-wider text-zinc-400">
										Stage: <strong className="text-zinc-200">{rawStage}</strong>
									</span>
									<span className="font-mono text-amber-300">
										{episode.render.progress}%
									</span>
								</div>
								<div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
									<div
										style={{ width: `${episode.render.progress}%` }}
										className="h-full bg-amber-500 transition-all duration-500"
									/>
								</div>
							</div>
						) : null}

						{episode.render.error ? (
							<div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
								{episode.render.error}
							</div>
						) : null}
					</div>
				</div>

				{/* Right: Final Rendered 1080p MP4 Player */}
				<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5 lg:col-span-7">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-zinc-100">
								Final Rendered Export (1080p · H.264 / AAC)
							</h2>
							<p className="text-xs text-zinc-400">
								Hosted permanently on Vercel Blob once the Sandbox render
								completes.
							</p>
						</div>

						{episode.render.outputBlobUrl ? (
							<div className="flex items-center gap-2">
								<a
									href={episode.render.outputBlobUrl}
									download={`${episode.title.replace(/[^a-zA-Z0-9-_]+/g, "-")}.mp4`}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
								>
									<Download className="h-3.5 w-3.5" />
									Download MP4
								</a>
								<button
									type="button"
									onClick={() => void handleDeleteOldRender()}
									disabled={deletingRender}
									className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/50 hover:text-red-300 disabled:opacity-50"
								>
									{deletingRender ? (
										<Loader2 className="h-3.5 w-3.5 animate-spin" />
									) : (
										<Trash2 className="h-3.5 w-3.5" />
									)}
									Delete Old Render
								</button>
							</div>
						) : null}
					</div>

					{episode.render.outputBlobUrl ? (
						<video
							src={episode.render.outputBlobUrl}
							controls
							className="mt-4 aspect-video w-full rounded-xl border border-zinc-800 bg-black"
						/>
					) : (
						<div className="mt-4 flex aspect-video flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-6 text-center text-xs text-zinc-500">
							<Film className="mb-2 h-7 w-7 text-zinc-600" />
							{isRendering
								? "Rendering your documentary inside Vercel Sandbox..."
								: "No final MP4 rendered yet. Click Render Final 1080p MP4 on the left."}
						</div>
					)}
				</div>
			</div>

			{/* Step 5 YouTube Launch Pack */}
			<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-6">
				<div className="flex items-center gap-2 border-b border-zinc-800 pb-4">
					<PlaySquare className="h-5 w-5 text-red-500" />
					<div>
						<h2 className="text-base font-semibold text-zinc-100">
							Step 5 YouTube Launch Pack
						</h2>
						<p className="text-xs text-zinc-400">
							A/B title &amp; thumbnail pairs, backup titles, chapter-synced
							description, &lt;500-char tags, and thumbnail generation prompt.
						</p>
					</div>
				</div>

				{!metadata ? (
					<p className="mt-6 text-xs text-zinc-500">
						No Step 5 metadata generated yet. Run the pipeline in Tab 1.
					</p>
				) : (
					<div className="mt-5 space-y-6">
						{/* 3 A/B Test Pairs */}
						<div>
							<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
								YouTube Studio A/B Test Combinations (3 Pairs)
							</h3>
							<div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
								{metadata.abPairs.map((pair, idx) => (
									<div
										key={idx}
										className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950/80 p-4"
									>
										<div>
											<div className="flex items-center justify-between">
												<span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
													Variant {String.fromCharCode(65 + idx)}
												</span>
												<span
													className={`font-mono text-[10px] ${
														pair.title.length <= 60
															? "text-zinc-500"
															: "text-red-400"
													}`}
												>
													{pair.title.length} / 60 chars
												</span>
											</div>
											<p className="mt-2 text-sm font-semibold leading-snug text-zinc-100">
												{pair.title}
											</p>
											<div className="mt-3 inline-block rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-bold tracking-wider text-amber-300">
												{pair.thumbnailText}
											</div>
											{pair.thumbnailConcept ? (
												<p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
													{pair.thumbnailConcept}
												</p>
											) : null}
										</div>
										<div className="mt-4 flex items-center gap-2 border-t border-zinc-800/80 pt-3">
											<CopyButton text={pair.title} label="Copy Title" />
											<CopyButton
												text={pair.thumbnailText}
												label="Copy Thumb Text"
											/>
										</div>
									</div>
								))}
							</div>
						</div>

						{/* 2 Backup Titles */}
						<div>
							<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
								Backup Titles (2)
							</h3>
							<div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
								{metadata.backupTitles.map((title, idx) => (
									<div
										key={idx}
										className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/80 px-3.5 py-2.5"
									>
										<div className="min-w-0">
											<p className="truncate text-xs font-medium text-zinc-200">
												{title}
											</p>
											<span className="font-mono text-[10px] text-zinc-500">
												{title.length} / 60 chars
											</span>
										</div>
										<CopyButton text={title} label="Copy" />
									</div>
								))}
							</div>
						</div>

						{/* Full Description with Synced Chapters */}
						<div>
							<div className="flex items-center justify-between">
								<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
									YouTube Description (With Aligned Chapters)
								</h3>
								<CopyButton
									text={metadata.description}
									label="Copy Description"
								/>
							</div>
							<pre className="mt-2.5 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 font-mono text-xs leading-relaxed text-zinc-300">
								{metadata.description}
							</pre>
						</div>

						{/* Tags + Thumbnail Prompt */}
						<div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
							<div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
								<div className="flex items-center justify-between">
									<div className="flex items-center gap-2">
										<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
											SEO Tags
										</h3>
										<span
											className={`font-mono text-[11px] ${
												commaTags.length < 500
													? "text-emerald-400"
													: "text-red-400"
											}`}
										>
											{commaTags.length} / 500 chars
										</span>
									</div>
									<CopyButton text={commaTags} label="Copy Tags" />
								</div>
								<div className="mt-3 flex flex-wrap gap-1.5">
									{metadata.tags.map((tag, idx) => (
										<span
											key={idx}
											className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300"
										>
											{tag}
										</span>
									))}
								</div>
							</div>

							<div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
								<div className="flex items-center justify-between">
									<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
										Thumbnail Background Image Prompt (No Text)
									</h3>
									<CopyButton
										text={metadata.thumbnailPrompt}
										label="Copy Prompt"
									/>
								</div>
								<p className="mt-3 text-xs leading-relaxed text-zinc-300">
									{metadata.thumbnailPrompt}
								</p>
							</div>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
