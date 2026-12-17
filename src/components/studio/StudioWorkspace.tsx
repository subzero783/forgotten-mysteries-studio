"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
	AlertTriangle,
	ArrowLeft,
	FileText,
	Film,
	Layers,
	Loader2,
	PlayCircle,
	Rocket,
	Video,
} from "lucide-react";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import {
	PIPELINE_STAGES,
	STATUS_LABEL,
	type EpisodeDTO,
} from "@/types/episode";
import { TabHeyGenSync } from "./TabHeyGenSync";
import { TabLivePreview } from "./TabLivePreview";
import { TabRenderExport } from "./TabRenderExport";
import { TabScriptPrompts } from "./TabScriptPrompts";
import { TabVisualWorkbench } from "./TabVisualWorkbench";

type StudioTabId = "script" | "heygen" | "visuals" | "preview" | "render";

const STUDIO_TABS: Array<{
	id: StudioTabId;
	step: number;
	label: string;
	icon: React.ComponentType<{ className?: string }>;
}> = [
	{ id: "script", step: 1, label: "Script & Prompts", icon: FileText },
	{ id: "heygen", step: 2, label: "HeyGen & Sync", icon: Video },
	{ id: "visuals", step: 3, label: "Visual Workbench", icon: Layers },
	{ id: "preview", step: 4, label: "Live Player Preview", icon: PlayCircle },
	{ id: "render", step: 5, label: "Render & YouTube Pack", icon: Rocket },
];

export function StudioWorkspace({ episodeId }: { episodeId: string }) {
	const [episode, setEpisode] = useState<EpisodeDTO | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [activeTab, setActiveTab] = useState<StudioTabId>("script");

	const fetchEpisode = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const res = await fetch(`/api/episodes/${episodeId}`, {
				cache: "no-store",
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to load episode");
			}
			setEpisode(data.episode);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load episode");
		} finally {
			setLoading(false);
		}
	}, [episodeId]);

	useEffect(() => {
		void fetchEpisode();
	}, [fetchEpisode]);

	if (loading) {
		return (
			<div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-zinc-400">
				<Loader2 className="h-6 w-6 animate-spin text-amber-400" />
				<span className="text-xs">Loading episode workspace...</span>
			</div>
		);
	}

	if (error || !episode) {
		return (
			<div className="mx-auto max-w-2xl px-4 py-16 text-center">
				<div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-6">
					<Film className="mx-auto h-7 w-7 text-red-400" />
					<h2 className="mt-3 text-sm font-semibold text-red-200">
						Could not load episode
					</h2>
					<p className="mt-1 text-xs text-red-300/80">
						{error ?? "Episode not found."}
					</p>
					<Link
						href="/"
						className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
					>
						<ArrowLeft className="h-3.5 w-3.5" />
						Back to Dashboard
					</Link>
				</div>
			</div>
		);
	}

	const currentStageIndex = PIPELINE_STAGES.indexOf(episode.status);

	return (
		<div className="pb-16">
			{/* Sticky Studio Header + Status Stepper + 5-Tab Bar */}
			<div className="sticky top-14 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur-md">
				<div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div className="flex items-center gap-3 min-w-0">
							<Link
								href="/"
								className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100"
								title="Back to Episodes Dashboard"
							>
								<ArrowLeft className="h-4 w-4" />
							</Link>
							<div className="min-w-0">
								<div className="flex flex-wrap items-center gap-2.5">
									<h1 className="truncate text-base font-semibold text-zinc-100 sm:text-lg">
										{episode.title}
									</h1>
									<StatusBadge status={episode.status} />
								</div>
								<p className="truncate text-xs text-zinc-500">
									{episode.topic}
								</p>
							</div>
						</div>

						{/* Compact 7-Stage Progress Stepper */}
						<div className="hidden xl:flex items-center gap-1">
							{PIPELINE_STAGES.map((stage, idx) => {
								const isCompleted =
									currentStageIndex >= 0 && idx < currentStageIndex;
								const isCurrent = episode.status === stage;
								return (
									<div key={stage} className="flex items-center gap-1">
										<span
											className={`rounded px-2 py-0.5 text-[10px] font-medium ${
												isCurrent
													? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
													: isCompleted
														? "bg-emerald-500/10 text-emerald-300"
														: "bg-zinc-900 text-zinc-500"
											}`}
										>
											{STATUS_LABEL[stage]}
										</span>
										{idx < PIPELINE_STAGES.length - 1 ? (
											<span className="text-zinc-700">›</span>
										) : null}
									</div>
								);
							})}
						</div>
					</div>

					{/* 5-Tab Navigation */}
					<nav
						className="mt-4 -mb-px flex items-center gap-1 overflow-x-auto"
						aria-label="Studio workspace tabs"
					>
						{STUDIO_TABS.map((tab) => {
							const Icon = tab.icon;
							const isActive = activeTab === tab.id;
							return (
								<button
									key={tab.id}
									type="button"
									onClick={() => setActiveTab(tab.id)}
									className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
										isActive
											? "border-amber-500 text-amber-300"
											: "border-transparent text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
									}`}
								>
									<Icon className="h-3.5 w-3.5" />
									<span>
										{tab.step}. {tab.label}
									</span>
								</button>
							);
						})}
					</nav>
				</div>
			</div>

			{/* Workspace Body */}
			<div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
				{episode.lastError ? (
					<div className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
						<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
						<div>
							<p className="font-semibold text-red-100">Last Pipeline Error</p>
							<p className="mt-0.5 text-red-200/90">{episode.lastError}</p>
						</div>
					</div>
				) : null}

				{activeTab === "script" ? (
					<TabScriptPrompts
						episode={episode}
						onEpisodeUpdated={setEpisode}
					/>
				) : null}

				{activeTab === "heygen" ? (
					<TabHeyGenSync episode={episode} onEpisodeUpdated={setEpisode} />
				) : null}

				{activeTab === "visuals" ? (
					<TabVisualWorkbench
						episode={episode}
						onEpisodeUpdated={setEpisode}
					/>
				) : null}

				{activeTab === "preview" ? (
					<TabLivePreview episode={episode} />
				) : null}

				{activeTab === "render" ? (
					<TabRenderExport episode={episode} onEpisodeUpdated={setEpisode} />
				) : null}
			</div>
		</div>
	);
}
