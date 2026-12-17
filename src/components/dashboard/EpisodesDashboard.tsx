"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
	ArrowUpRight,
	Clock,
	Film,
	Layers,
	Loader2,
	Plus,
	RefreshCw,
	Search,
	Trash2,
} from "lucide-react";
import {
	formatSecondsToTimecode,
	type EpisodeStatus,
	type EpisodeSummaryDTO,
} from "@/types/episode";
import { NewEpisodeDrawer } from "./NewEpisodeDrawer";
import { StatusBadge } from "./StatusBadge";

type FilterMode = "ALL" | "IN_PROGRESS" | "COMPLETED" | "FAILED";

function matchesFilter(status: EpisodeStatus, filter: FilterMode): boolean {
	if (filter === "ALL") return true;
	if (filter === "COMPLETED") return status === "COMPLETED";
	if (filter === "FAILED") return status === "FAILED";
	return status !== "COMPLETED" && status !== "FAILED";
}

function formatRelativeDate(iso: string): string {
	try {
		return new Intl.DateTimeFormat("en-US", {
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}).format(new Date(iso));
	} catch {
		return iso;
	}
}

export function EpisodesDashboard() {
	const [episodes, setEpisodes] = useState<EpisodeSummaryDTO[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [filter, setFilter] = useState<FilterMode>("ALL");
	const [search, setSearch] = useState("");
	const [drawerOpen, setDrawerOpen] = useState(false);
	const [deletingId, setDeletingId] = useState<string | null>(null);

	const loadEpisodes = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const res = await fetch("/api/episodes", { cache: "no-store" });
			const data = (await res.json()) as {
				episodes?: EpisodeSummaryDTO[];
				error?: string;
			};
			if (!res.ok) {
				throw new Error(data.error || "Failed to load episodes");
			}
			setEpisodes(data.episodes ?? []);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load episodes");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadEpisodes();
	}, [loadEpisodes]);

	async function handleDelete(episode: EpisodeSummaryDTO) {
		const confirmed = window.confirm(
			`Delete "${episode.title}"? This removes the Episode document from MongoDB.`,
		);
		if (!confirmed) return;

		setDeletingId(episode._id);
		try {
			const res = await fetch(`/api/episodes/${episode._id}`, {
				method: "DELETE",
			});
			if (!res.ok) {
				const data = (await res.json()) as { error?: string };
				throw new Error(data.error || "Failed to delete episode");
			}
			setEpisodes((prev) => prev.filter((item) => item._id !== episode._id));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to delete episode");
		} finally {
			setDeletingId(null);
		}
	}

	const filteredEpisodes = useMemo(() => {
		const q = search.trim().toLowerCase();
		return episodes.filter((ep) => {
			if (!matchesFilter(ep.status, filter)) return false;
			if (!q) return true;
			return (
				ep.title.toLowerCase().includes(q) ||
				ep.topic.toLowerCase().includes(q)
			);
		});
	}, [episodes, filter, search]);

	const counts = useMemo(
		() => ({
			ALL: episodes.length,
			IN_PROGRESS: episodes.filter(
				(e) => e.status !== "COMPLETED" && e.status !== "FAILED",
			).length,
			COMPLETED: episodes.filter((e) => e.status === "COMPLETED").length,
			FAILED: episodes.filter((e) => e.status === "FAILED").length,
		}),
		[episodes],
	);

	return (
		<div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
			{/* Top Hero & Primary CTA */}
			<div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">
						Production Vault
					</p>
					<h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">
						Documentary Episodes
					</h1>
					<p className="mt-1 text-sm text-zinc-400">
						Script, narrate, align at 30fps, source archival footage, and render
						1080p documentaries directly on Vercel.
					</p>
				</div>
				<div className="flex items-center gap-2.5">
					<button
						type="button"
						onClick={() => void loadEpisodes()}
						className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
					>
						<RefreshCw
							className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
						/>
						Refresh
					</button>
					<button
						type="button"
						onClick={() => setDrawerOpen(true)}
						className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-400"
					>
						<Plus className="h-4 w-4" />
						New Episode
					</button>
				</div>
			</div>

			{/* Filter Pills + Search */}
			<div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex flex-wrap items-center gap-1.5">
					{(
						[
							["ALL", "All"],
							["IN_PROGRESS", "In Progress"],
							["COMPLETED", "Completed"],
							["FAILED", "Failed"],
						] as const
					).map(([key, label]) => (
						<button
							key={key}
							type="button"
							onClick={() => setFilter(key)}
							className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
								filter === key
									? "border-amber-500/50 bg-amber-500/15 text-amber-300"
									: "border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
							}`}
						>
							{label}{" "}
							<span className="ml-1 text-[11px] opacity-70">{counts[key]}</span>
						</button>
					))}
				</div>

				<div className="relative w-full sm:w-72">
					<Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
					<input
						type="text"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Filter by title or topic..."
						className="w-full rounded-lg border border-zinc-800 bg-zinc-900/80 py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
					/>
				</div>
			</div>

			{/* Error Banner */}
			{error ? (
				<div className="mt-6 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
					{error}
				</div>
			) : null}

			{/* Content Grid */}
			{loading ? (
				<div className="mt-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
					<Loader2 className="h-6 w-6 animate-spin text-amber-400" />
					<span className="text-xs">Loading documentary vault...</span>
				</div>
			) : filteredEpisodes.length === 0 ? (
				<div className="mt-12 flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-16 text-center">
					<span className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-amber-400">
						<Film className="h-5 w-5" />
					</span>
					<h3 className="mt-4 text-sm font-semibold text-zinc-200">
						{episodes.length === 0
							? "No episodes yet"
							: "No episodes match this filter"}
					</h3>
					<p className="mt-1 max-w-sm text-xs text-zinc-400">
						{episodes.length === 0
							? "Create your first Forgotten Mysteries episode to launch the automated research, script, avatar, archival, and render pipeline."
							: "Try switching status filters or clearing the search box."}
					</p>
					{episodes.length === 0 ? (
						<button
							type="button"
							onClick={() => setDrawerOpen(true)}
							className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
						>
							<Plus className="h-4 w-4" />
							Create First Episode
						</button>
					) : null}
				</div>
			) : (
				<div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
					{filteredEpisodes.map((ep) => (
						<div
							key={ep._id}
							className="group flex flex-col justify-between rounded-xl border border-zinc-800/90 bg-zinc-900/75 p-5 transition hover:border-amber-500/40 hover:bg-zinc-900"
						>
							<div>
								<div className="flex items-start justify-between gap-2">
									<StatusBadge status={ep.status} />
									<span className="text-[11px] text-zinc-500">
										{formatRelativeDate(ep.updatedAt)}
									</span>
								</div>

								<Link
									href={`/episodes/${ep._id}`}
									className="mt-3 block text-base font-semibold leading-snug text-zinc-100 transition group-hover:text-amber-300"
								>
									{ep.title}
								</Link>
								<p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
									{ep.topic}
								</p>

								{ep.lastError ? (
									<p className="mt-2.5 line-clamp-2 rounded-md border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300">
										{ep.lastError}
									</p>
								) : null}
							</div>

							<div className="mt-5 flex items-center justify-between border-t border-zinc-800/80 pt-3.5">
								<div className="flex items-center gap-3 text-[11px] text-zinc-400">
									<span className="inline-flex items-center gap-1">
										<Layers className="h-3.5 w-3.5 text-zinc-500" />
										{ep.beatCount} beats
									</span>
									<span className="inline-flex items-center gap-1">
										<Clock className="h-3.5 w-3.5 text-zinc-500" />
										{formatSecondsToTimecode(ep.heygen?.durationSeconds)}
									</span>
								</div>

								<div className="flex items-center gap-1.5">
									<button
										type="button"
										onClick={() => void handleDelete(ep)}
										disabled={deletingId === ep._id}
										className="rounded-md p-1.5 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-400 disabled:opacity-50"
										title="Delete episode"
									>
										{deletingId === ep._id ? (
											<Loader2 className="h-3.5 w-3.5 animate-spin" />
										) : (
											<Trash2 className="h-3.5 w-3.5" />
										)}
									</button>
									<Link
										href={`/episodes/${ep._id}`}
										className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-100 transition hover:border-amber-500/50 hover:bg-amber-500/15 hover:text-amber-200"
									>
										Open Studio
										<ArrowUpRight className="h-3.5 w-3.5" />
									</Link>
								</div>
							</div>
						</div>
					))}
				</div>
			)}

			<NewEpisodeDrawer
				open={drawerOpen}
				onClose={() => setDrawerOpen(false)}
			/>
		</div>
	);
}
