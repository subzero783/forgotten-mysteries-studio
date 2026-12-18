"use client";

import { useEffect, useMemo, useState } from "react";
import {
	CheckCircle2,
	Loader2,
	Play,
	RotateCcw,
	Save,
	Sparkles,
} from "lucide-react";
import type { EpisodeDTO } from "@/types/episode";
import { CopyButton } from "./CopyButton";

interface TabScriptPromptsProps {
	episode: EpisodeDTO;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
}

type DocTab = "step1" | "step2" | "step3" | "source";

function countWords(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return trimmed.split(/\s+/).length;
}

export function TabScriptPrompts({
	episode,
	onEpisodeUpdated,
}: TabScriptPromptsProps) {
	const [activeDoc, setActiveDoc] = useState<DocTab>("step3");
	const [step1, setStep1] = useState(episode.pipeline.step1ResearchBrief);
	const [step2, setStep2] = useState(episode.pipeline.step2Outline);
	const [step3, setStep3] = useState(episode.pipeline.step3FullScript);
	const [sourceText, setSourceText] = useState(episode.sourceText);

	const [runningStep, setRunningStep] = useState<number | null>(null);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setStep1(episode.pipeline.step1ResearchBrief);
		setStep2(episode.pipeline.step2Outline);
		setStep3(episode.pipeline.step3FullScript);
		setSourceText(episode.sourceText);
	}, [
		episode.pipeline.step1ResearchBrief,
		episode.pipeline.step2Outline,
		episode.pipeline.step3FullScript,
		episode.sourceText,
	]);

	const ratioStats = useMemo(() => {
		const total = episode.beats.length;
		if (total === 0) {
			return {
				total: 0,
				archivalCount: 0,
				archivalPct: 0,
				avatarCount: 0,
				avatarPct: 0,
				flowCount: 0,
				flowPct: 0,
			};
		}
		const archivalCount = episode.beats.filter(
			(b) =>
				b.visualSource === "ARCHIVAL_IMAGE" ||
				b.visualSource === "ARCHIVAL_VIDEO",
		).length;
		const avatarCount = episode.beats.filter(
			(b) => b.visualSource === "AVATAR",
		).length;
		const flowCount = episode.beats.filter(
			(b) =>
				b.visualSource === "GOOGLE_FLOW_HERO" ||
				b.visualSource === "AI_IMAGE",
		).length;

		return {
			total,
			archivalCount,
			archivalPct: Math.round((archivalCount / total) * 100),
			avatarCount,
			avatarPct: Math.round((avatarCount / total) * 100),
			flowCount,
			flowPct: Math.round((flowCount / total) * 100),
		};
	}, [episode.beats]);

	async function runPipeline(startStep: 1 | 2 | 3 | 4 | 5) {
		setRunningStep(startStep);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(
				`/api/episodes/${episode._id}/generate-pipeline`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ startStep }),
				},
			);
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				completedSteps?: number[];
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Pipeline execution failed");
			}
			onEpisodeUpdated(data.episode);
			setNotice(
				`Completed Steps ${(data.completedSteps ?? []).join(" → ")} successfully.`,
			);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Pipeline execution failed",
			);
		} finally {
			setRunningStep(null);
		}
	}

	async function handleSave() {
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					sourceText,
					pipeline: {
						step1ResearchBrief: step1,
						step2Outline: step2,
						step3FullScript: step3,
					},
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to save edits");
			}
			onEpisodeUpdated(data.episode);
			setNotice("Saved script & prompt edits to MongoDB.");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to save edits");
		} finally {
			setSaving(false);
		}
	}

	const currentText =
		activeDoc === "step1"
			? step1
			: activeDoc === "step2"
				? step2
				: activeDoc === "step3"
					? step3
					: sourceText;

	return (
		<div className="space-y-6">
			{/* Pipeline Controls Card */}
			<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5">
				<div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
					<div>
						<h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
							<Sparkles className="h-4 w-4 text-amber-400" />
							Gemini 5-Step Documentary Pipeline
						</h2>
						<p className="mt-1 text-xs text-zinc-400">
							Chains Research Brief → 9-Part Outline → Tagged Script + Sanitized
							Narration → Hybrid Beats JSON → YouTube Metadata.
						</p>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<button
							type="button"
							onClick={() => void runPipeline(1)}
							disabled={runningStep !== null}
							className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
						>
							{runningStep === 1 ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Play className="h-3.5 w-3.5" />
							)}
							{runningStep === 1
								? "Running Steps 1→5..."
								: "Run Full Pipeline (Steps 1→5)"}
						</button>

						{([2, 3, 4, 5] as const).map((stepNum) => (
							<button
								key={stepNum}
								type="button"
								onClick={() => void runPipeline(stepNum)}
								disabled={runningStep !== null}
								className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-800/80 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
							>
								{runningStep === stepNum ? (
									<Loader2 className="h-3 w-3 animate-spin" />
								) : (
									<RotateCcw className="h-3 w-3" />
								)}
								From Step {stepNum}
							</button>
						))}
					</div>
				</div>

				{error ? (
					<div className="mt-4 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
						{error}
					</div>
				) : null}

				{notice ? (
					<div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
						<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
						<span>{notice}</span>
					</div>
				) : null}
			</div>

			{/* Step 4 Hybrid Visual Mix Ratio Bar */}
			<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
							Step 4 Hybrid Visual Mix ({ratioStats.total} Beats)
						</h3>
						<p className="mt-0.5 text-[11px] text-zinc-500">
							Target mix: 50–60% Archival · 20–30% Avatar · Max 4–6 Google Flow
							Hero clips (no back-to-back Flow beats).
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-3 text-xs">
						<span className="inline-flex items-center gap-1.5 text-sky-300">
							<span className="h-2 w-2 rounded-full bg-sky-400" />
							Archival: <strong>{ratioStats.archivalPct}%</strong> (
							{ratioStats.archivalCount})
						</span>
						<span className="inline-flex items-center gap-1.5 text-emerald-300">
							<span className="h-2 w-2 rounded-full bg-emerald-400" />
							Avatar: <strong>{ratioStats.avatarPct}%</strong> (
							{ratioStats.avatarCount})
						</span>
						<span className="inline-flex items-center gap-1.5 text-amber-300">
							<span className="h-2 w-2 rounded-full bg-amber-400" />
							Google Flow Hero: <strong>{ratioStats.flowCount} / 6 max</strong>
						</span>
					</div>
				</div>

				<div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
					{ratioStats.total > 0 ? (
						<>
							<div
								style={{ width: `${ratioStats.archivalPct}%` }}
								className="bg-sky-400/90 transition-all"
							/>
							<div
								style={{ width: `${ratioStats.avatarPct}%` }}
								className="bg-emerald-400/90 transition-all"
							/>
							<div
								style={{ width: `${ratioStats.flowPct}%` }}
								className="bg-amber-400 transition-all"
							/>
						</>
					) : null}
				</div>
			</div>

			{/* Sub-tabbed Script & Prompt Editors */}
			<div className="rounded-xl border border-zinc-800 bg-zinc-900/75">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
					<div className="flex flex-wrap items-center gap-1.5">
						{(
							[
								["step1", "Step 1: Research Brief"],
								["step2", "Step 2: 9-Part Outline"],
								["step3", "Step 3: Tagged Script"],
								["source", "Raw Source Notes"],
							] as const
						).map(([key, label]) => (
							<button
								key={key}
								type="button"
								onClick={() => setActiveDoc(key)}
								className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
									activeDoc === key
										? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
										: "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
								}`}
							>
								{label}
							</button>
						))}
					</div>

					<div className="flex items-center gap-2">
						<span className="text-[11px] text-zinc-500">
							{countWords(currentText).toLocaleString()} words
						</span>
						<CopyButton text={currentText} label="Copy" />
						<button
							type="button"
							onClick={() => void handleSave()}
							disabled={saving}
							className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
						>
							{saving ? (
								<Loader2 className="h-3 w-3 animate-spin" />
							) : (
								<Save className="h-3 w-3" />
							)}
							Save Edits
						</button>
					</div>
				</div>

				<div className="p-4">
					<textarea
						rows={22}
						value={currentText}
						onChange={(e) => {
							const val = e.target.value;
							if (activeDoc === "step1") setStep1(val);
							else if (activeDoc === "step2") setStep2(val);
							else if (activeDoc === "step3") setStep3(val);
							else setSourceText(val);
						}}
						placeholder="Run the pipeline above to generate this document, or paste/edit manually..."
						className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-4 font-mono text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
					/>
				</div>
			</div>
		</div>
	);
}
