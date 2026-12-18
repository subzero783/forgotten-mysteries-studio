"use client";

import { useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
	CheckCircle2,
	Clock,
	CloudDownload,
	Film,
	Image as ImageIcon,
	Loader2,
	Search,
	Sparkles,
	UploadCloud,
	User,
	Wand2,
	X,
} from "lucide-react";
import type { ResolvedOverlayWindow } from "@/lib/validation/render";
import {
	formatFrameToTimecode,
	formatSecondsToTimecode,
	type AvatarLayout,
	type EpisodeBeatDTO,
	type EpisodeDTO,
	type KenBurnsMotion,
	type VisualSource,
} from "@/types/episode";
import { CopyButton } from "./CopyButton";

type RepoKey = "WIKIMEDIA" | "LOC" | "INTERNET_ARCHIVE" | "PIXABAY";

const REPO_OPTIONS: Array<{ key: RepoKey; label: string }> = [
	{ key: "WIKIMEDIA", label: "Wikimedia" },
	{ key: "LOC", label: "LOC" },
	{ key: "INTERNET_ARCHIVE", label: "Internet Archive" },
	{ key: "PIXABAY", label: "Pixabay" },
];

const VISUAL_MODE_BUTTONS: Array<{
	source: VisualSource;
	label: string;
	icon: React.ComponentType<{ className?: string }>;
}> = [
	{ source: "AVATAR", label: "Avatar Only", icon: User },
	{ source: "ARCHIVAL_IMAGE", label: "Archival Image", icon: ImageIcon },
	{ source: "ARCHIVAL_VIDEO", label: "Archival Video", icon: Film },
	{ source: "UPLOADED_MEDIA", label: "Upload Image / MP4", icon: UploadCloud },
	{ source: "AI_IMAGE", label: "AI Image (Nano Banana 3)", icon: Sparkles },
];

export interface BeatCardProps {
	episodeId: string;
	beat: EpisodeBeatDTO;
	overlayWindow: ResolvedOverlayWindow<EpisodeBeatDTO> | null;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
	onError: (message: string) => void;
	onNotice: (message: string) => void;
}

const DURATION_PRESETS: Array<{ label: string; value: number | null }> = [
	{ label: "Match Beat", value: null },
	{ label: "4s", value: 4 },
	{ label: "6s", value: 6 },
	{ label: "8s", value: 8 },
	{ label: "12s", value: 12 },
];

function cleanWordToken(raw: string): string {
	return raw.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
}

function isBeatVideoAsset(beat: EpisodeBeatDTO): boolean {
	if (beat.uploadedMediaType === "video") return true;
	if (beat.uploadedMediaType === "image") return false;
	if (
		beat.visualSource === "ARCHIVAL_VIDEO" ||
		beat.visualSource === "GOOGLE_FLOW_HERO"
	) {
		const url = (beat.cachedBlobUrl ?? beat.selectedAssetUrl ?? "").toLowerCase();
		if (
			url.endsWith(".jpg") ||
			url.endsWith(".jpeg") ||
			url.endsWith(".png") ||
			url.endsWith(".webp")
		) {
			return false;
		}
		return true;
	}
	const url = (beat.cachedBlobUrl ?? beat.selectedAssetUrl ?? "").toLowerCase();
	return url.includes(".mp4") || url.includes(".webm") || url.includes(".mov");
}

export function BeatCard({
	episodeId,
	beat,
	overlayWindow,
	onEpisodeUpdated,
	onError,
	onNotice,
}: BeatCardProps) {
	const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

	const words = useMemo(
		() => beat.narratorText.split(/\s+/).filter(Boolean),
		[beat.narratorText],
	);

	// Word-token multi-selection + editable phrase bar
	const [selectedWordIndices, setSelectedWordIndices] = useState<number[]>([]);
	const [phraseInput, setPhraseInput] = useState(
		beat.archivalSearch?.primaryQuery ?? "",
	);
	// Default repos: Wikimedia, LOC, Internet Archive ON; Pixabay OFF by default
	const [selectedRepos, setSelectedRepos] = useState<RepoKey[]>([
		"WIKIMEDIA",
		"LOC",
		"INTERNET_ARCHIVE",
	]);

	// Inline Nano Banana 3 generator state
	const [showAiPanel, setShowAiPanel] = useState(
		beat.visualSource === "AI_IMAGE" ||
			beat.visualSource === "GOOGLE_FLOW_HERO",
	);
	const [aiPrompt, setAiPrompt] = useState(
		beat.googleFlow?.imagePrompt ?? "",
	);
	const [aiImageSize, setAiImageSize] = useState<"1K" | "2K">("1K");
	const [generatingAi, setGeneratingAi] = useState(false);

	// Inline beat field drafts & async indicators
	const [lowerThirdDraft, setLowerThirdDraft] = useState(
		beat.lowerThirdText ?? "",
	);
	const [mediaStartDraft, setMediaStartDraft] = useState(
		String(beat.mediaStartSeconds ?? 0),
	);
	const [overlayDurationDraft, setOverlayDurationDraft] = useState(
		beat.overlayDurationSec != null ? String(beat.overlayDurationSec) : "",
	);
	const [overlayDelayDraft, setOverlayDelayDraft] = useState(
		String(beat.overlayStartOffsetSec ?? 0),
	);
	const [searching, setSearching] = useState(false);
	const [mirroring, setMirroring] = useState(false);
	const [uploading, setUploading] = useState(false);

	async function patchBeat(
		fields: Partial<EpisodeBeatDTO>,
	): Promise<EpisodeDTO | null> {
		try {
			const res = await fetch(`/api/episodes/${episodeId}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					beatUpdate: {
						beatIndex: beat.beatIndex,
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
			onError(err instanceof Error ? err.message : "Failed to update beat");
			return null;
		}
	}

	function toggleWordIndex(idx: number) {
		setSelectedWordIndices((prev) => {
			const next = prev.includes(idx)
				? prev.filter((i) => i !== idx)
				: [...prev, idx].sort((a, b) => a - b);
			const builtPhrase = next
				.map((i) => cleanWordToken(words[i] ?? ""))
				.filter(Boolean)
				.join(" ");
			setPhraseInput(builtPhrase);
			return next;
		});
	}

	function handleTextHighlight() {
		const selection = window.getSelection()?.toString().trim();
		if (selection && selection.length >= 2) {
			const cleaned = selection.replace(/\s+/g, " ").trim();
			setPhraseInput(cleaned);
		}
	}

	function toggleRepo(repo: RepoKey) {
		setSelectedRepos((prev) => {
			if (prev.includes(repo)) {
				if (prev.length === 1) return prev; // Keep at least 1 repo active
				return prev.filter((r) => r !== repo);
			}
			return [...prev, repo];
		});
	}

	async function handleModeSwitch(nextSource: VisualSource) {
		const updates: Partial<EpisodeBeatDTO> = {
			visualSource: nextSource,
		};
		if (nextSource === "AVATAR") {
			updates.avatarLayout = "FULLSCREEN";
		} else if (beat.avatarLayout === "FULLSCREEN") {
			updates.avatarLayout = "NONE";
		}
		if (nextSource === "AI_IMAGE") {
			setShowAiPanel(true);
			if (!aiPrompt.trim()) {
				const seed = phraseInput.trim() || beat.narratorText;
				setAiPrompt(
					`Historical documentary scene depicting ${seed} (${beat.sectionName}, mood: ${beat.mood})`,
				);
			}
		}
		await patchBeat(updates);
	}

	async function handleSearchArchival() {
		const query = phraseInput.trim() || beat.archivalSearch?.primaryQuery || "";
		if (!query) {
			onError("Select words or type a search phrase first.");
			return;
		}
		setSearching(true);
		try {
			const mediaType =
				beat.visualSource === "ARCHIVAL_VIDEO" ? "video" : "image";
			const res = await fetch(`/api/episodes/${episodeId}/fetch-archival`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					beatIndex: beat.beatIndex,
					customQuery: query,
					repos: selectedRepos,
					mediaType,
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Archival search failed");
			}
			onEpisodeUpdated(data.episode);
			onNotice(`Archival search completed for Beat #${beat.beatIndex}.`);
		} catch (err) {
			onError(err instanceof Error ? err.message : "Archival search failed");
		} finally {
			setSearching(false);
		}
	}

	async function handleMirrorAsset(sourceUrl: string) {
		setMirroring(true);
		try {
			const res = await fetch(`/api/episodes/${episodeId}/mirror-asset`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ beatIndex: beat.beatIndex, sourceUrl }),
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
			onError(
				err instanceof Error ? err.message : "Failed to cache asset in Blob",
			);
		} finally {
			setMirroring(false);
		}
	}

	async function handleSelectCandidate(
		candidateUrl: string,
		mediaType: "image" | "video",
	) {
		const nextVisualSource: VisualSource =
			mediaType === "video" ? "ARCHIVAL_VIDEO" : "ARCHIVAL_IMAGE";
		const updated = await patchBeat({
			visualSource: nextVisualSource,
			avatarLayout:
				beat.avatarLayout === "FULLSCREEN" ? "NONE" : beat.avatarLayout,
			selectedAssetUrl: candidateUrl,
			cachedBlobUrl: null,
			uploadedMediaType: mediaType,
		});
		if (updated) {
			void handleMirrorAsset(candidateUrl);
		}
	}

	function openAiGeneratorFromSelection() {
		setShowAiPanel(true);
		const seed = phraseInput.trim();
		if (seed) {
			setAiPrompt(
				`Historical archival documentary scene showing ${seed}. Context: ${beat.sectionName} (${beat.mood}).`,
			);
		} else if (!aiPrompt.trim()) {
			setAiPrompt(
				`Historical documentary still illustrating: ${beat.narratorText} (${beat.mood}).`,
			);
		}
	}

	async function handleGenerateAiImage() {
		const cleanPrompt = aiPrompt.trim();
		if (cleanPrompt.length < 3) {
			onError("Enter an image prompt (at least 3 characters) first.");
			return;
		}
		setGeneratingAi(true);
		try {
			const res = await fetch(`/api/episodes/${episodeId}/generate-image`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					beatIndex: beat.beatIndex,
					prompt: cleanPrompt,
					aspectRatio: "16:9",
					imageSize: aiImageSize,
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				model?: string;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Nano Banana 3 image generation failed");
			}
			onEpisodeUpdated(data.episode);
			onNotice(
				`Generated 16:9 AI Image for Beat #${beat.beatIndex} via ${data.model ?? "gemini-nano-banana-3"}.`,
			);
		} catch (err) {
			onError(
				err instanceof Error ? err.message : "Nano Banana 3 generation failed",
			);
		} finally {
			setGeneratingAi(false);
		}
	}

	async function handleMediaUpload(file: File) {
		setUploading(true);
		try {
			const isVideo = file.type.startsWith("video/");
			const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
			const pathname = `episodes/${episodeId}/upload-beat-${beat.beatIndex}-${safeName}`;

			const blob = await upload(pathname, file, {
				access: "public",
				handleUploadUrl: "/api/upload",
				multipart: true,
				clientPayload: JSON.stringify({
					episodeId,
					beatIndex: beat.beatIndex,
					kind: isVideo ? "google-flow-hero" : "custom-archival",
				}),
			});

			await patchBeat({
				visualSource: "UPLOADED_MEDIA",
				avatarLayout:
					beat.avatarLayout === "FULLSCREEN" ? "NONE" : beat.avatarLayout,
				selectedAssetUrl: blob.url,
				cachedBlobUrl: blob.url,
				uploadedMediaType: isVideo ? "video" : "image",
			});
			onNotice(
				`Uploaded ${isVideo ? "video" : "image"} for Beat #${beat.beatIndex} directly to Vercel Blob.`,
			);
		} catch (err) {
			onError(err instanceof Error ? err.message : "Direct Blob upload failed");
		} finally {
			setUploading(false);
		}
	}

	async function handleCommitMediaStart(secondsValue: number) {
		const clamped = Math.max(0, Math.round(secondsValue * 10) / 10);
		setMediaStartDraft(String(clamped));
		await patchBeat({ mediaStartSeconds: clamped });
	}

	async function handleOverlayDurationPreset(value: number | null) {
		setOverlayDurationDraft(value != null ? String(value) : "");
		await patchBeat({ overlayDurationSec: value });
	}

	async function handleCommitOverlayDuration() {
		const trimmed = overlayDurationDraft.trim();
		if (!trimmed) {
			if (beat.overlayDurationSec != null) {
				await patchBeat({ overlayDurationSec: null });
			}
			return;
		}
		const parsed = Number.parseFloat(trimmed);
		if (Number.isFinite(parsed) && parsed > 0) {
			const rounded = Math.round(parsed * 10) / 10;
			setOverlayDurationDraft(String(rounded));
			await patchBeat({ overlayDurationSec: rounded });
		}
	}

	async function handleCommitOverlayDelay() {
		const trimmed = overlayDelayDraft.trim();
		const parsed = trimmed ? Number.parseFloat(trimmed) : 0;
		const clamped =
			Number.isFinite(parsed) && parsed >= 0
				? Math.round(parsed * 10) / 10
				: 0;
		setOverlayDelayDraft(String(clamped));
		if (clamped !== (beat.overlayStartOffsetSec ?? 0)) {
			await patchBeat({ overlayStartOffsetSec: clamped });
		}
	}

	const isNonAvatarBeat =
		beat.visualSource !== "AVATAR" && beat.avatarLayout !== "FULLSCREEN";

	const activeAssetUrl = beat.cachedBlobUrl ?? beat.selectedAssetUrl;
	const showVideoScrubber =
		beat.visualSource !== "AVATAR" &&
		Boolean(activeAssetUrl) &&
		isBeatVideoAsset(beat);
	const showArchivalGallery =
		beat.visualSource === "ARCHIVAL_IMAGE" ||
		beat.visualSource === "ARCHIVAL_VIDEO" ||
		beat.candidates.length > 0;
	const activeVisualMode: VisualSource =
		beat.visualSource === "GOOGLE_FLOW_HERO" ? "AI_IMAGE" : beat.visualSource;

	return (
		<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5">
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

				{/* Asset Status Badge */}
				<div className="flex items-center gap-2 text-[11px]">
					{beat.visualSource === "AVATAR" ? (
						<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
							<User className="h-3 w-3" />
							Avatar Only
						</span>
					) : beat.cachedBlobUrl ? (
						<span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-emerald-300">
							<CheckCircle2 className="h-3 w-3" />
							Cached in Blob
						</span>
					) : beat.selectedAssetUrl ? (
						<button
							type="button"
							onClick={() => void handleMirrorAsset(beat.selectedAssetUrl!)}
							disabled={mirroring}
							className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-amber-300 transition hover:bg-amber-500/20"
						>
							{mirroring ? (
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

			{/* 5-Mode Segmented Visual Mode Switcher */}
			<div className="mt-3 flex flex-wrap items-center gap-1.5">
				{VISUAL_MODE_BUTTONS.map(({ source, label, icon: Icon }) => {
					const active = activeVisualMode === source;
					return (
						<button
							key={source}
							type="button"
							onClick={() => void handleModeSwitch(source)}
							className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
								active
									? "border-amber-500/60 bg-amber-500/15 text-amber-200"
									: "border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
							}`}
						>
							<Icon className="h-3.5 w-3.5" />
							{label}
						</button>
					);
				})}
			</div>

			{/* Interactive Clickable Word-Token Narration Selector */}
			<div className="mt-4 rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-3.5">
				<div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-zinc-500">
					<span>
						Click words or highlight narration to build search / image prompt
					</span>
					{selectedWordIndices.length > 0 ? (
						<span className="text-amber-400">
							{selectedWordIndices.length} word(s) selected
						</span>
					) : null}
				</div>

				<div
					onMouseUp={handleTextHighlight}
					className="mt-2 flex flex-wrap gap-1 text-sm leading-relaxed"
				>
					{words.map((token, idx) => {
						const isSelected = selectedWordIndices.includes(idx);
						return (
							<button
								key={`${idx}-${token}`}
								type="button"
								onClick={() => toggleWordIndex(idx)}
								className={`rounded px-1 py-0.5 transition ${
									isSelected
										? "bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/50"
										: "text-zinc-200 hover:bg-zinc-800 hover:text-white"
								}`}
							>
								{token}
							</button>
						);
					})}
				</div>

				{/* Selected Phrase Bar + Instant Actions + Repo Chips */}
				<div className="mt-3 space-y-2.5 border-t border-zinc-800/80 pt-3">
					<div className="flex flex-col gap-2 lg:flex-row lg:items-center">
						<div className="relative flex-1">
							<input
								type="text"
								value={phraseInput}
								onChange={(e) => setPhraseInput(e.target.value)}
								placeholder="Selected words or custom search phrase..."
								className="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 pl-3 pr-8 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
							/>
							{phraseInput ? (
								<button
									type="button"
									onClick={() => {
										setPhraseInput("");
										setSelectedWordIndices([]);
									}}
									className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
									title="Clear phrase"
								>
									<X className="h-3.5 w-3.5" />
								</button>
							) : null}
						</div>

						<div className="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={() => void handleSearchArchival()}
								disabled={searching}
								className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
							>
								{searching ? (
									<Loader2 className="h-3.5 w-3.5 animate-spin" />
								) : (
									<Search className="h-3.5 w-3.5" />
								)}
								Search Archival
							</button>

							<button
								type="button"
								onClick={openAiGeneratorFromSelection}
								className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
							>
								<Sparkles className="h-3.5 w-3.5" />
								Generate Image (Nano Banana 3)
							</button>
						</div>
					</div>

					{/* Compact Repo Toggle Chips */}
					<div className="flex flex-wrap items-center gap-1.5 text-[11px]">
						<span className="text-zinc-500">Repos:</span>
						{REPO_OPTIONS.map(({ key, label }) => {
							const active = selectedRepos.includes(key);
							return (
								<button
									key={key}
									type="button"
									onClick={() => toggleRepo(key)}
									className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition ${
										active
											? "border-sky-500/50 bg-sky-500/15 text-sky-200"
											: "border-zinc-800 bg-zinc-900 text-zinc-500 hover:text-zinc-300"
									}`}
								>
									{active ? "✓ " : ""}
									{label}
								</button>
							);
						})}
					</div>
				</div>
			</div>

			{/* Compact Beat Settings Row */}
			<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
				<label className="flex flex-col gap-1">
					<span className="text-[11px] text-zinc-500">Avatar Layout</span>
					<select
						value={beat.avatarLayout}
						onChange={(e) =>
							void patchBeat({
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
						Ken Burns Motion (Default: STATIC)
					</span>
					<select
						value={beat.kenBurnsMotion ?? "STATIC"}
						onChange={(e) =>
							void patchBeat({
								kenBurnsMotion: e.target.value as KenBurnsMotion,
							})
						}
						className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-amber-500/60 focus:outline-none"
					>
						<option value="STATIC">STATIC</option>
						<option value="SLOW_ZOOM_IN">SLOW_ZOOM_IN</option>
						<option value="SLOW_ZOOM_OUT">SLOW_ZOOM_OUT</option>
						<option value="PAN_LEFT">PAN_LEFT</option>
						<option value="PAN_RIGHT">PAN_RIGHT</option>
					</select>
				</label>

				<label className="flex flex-col gap-1">
					<span className="text-[11px] text-zinc-500">
						Lower-Third Citation
					</span>
					<input
						type="text"
						value={lowerThirdDraft}
						onChange={(e) => setLowerThirdDraft(e.target.value)}
						onBlur={() => {
							const trimmed = lowerThirdDraft.trim();
							if (trimmed !== (beat.lowerThirdText ?? "")) {
								void patchBeat({ lowerThirdText: trimmed || null });
							}
						}}
						placeholder="e.g., National Archives · 1959"
						className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
					/>
				</label>
			</div>

			{/* On-Screen Duration & Start Delay Control Row (Non-Avatar Beats) */}
			{isNonAvatarBeat ? (
				<div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-3.5 py-3 lg:flex-row lg:items-center lg:justify-between">
					<div className="flex flex-wrap items-center gap-2">
						<span className="flex items-center gap-1 text-[11px] font-medium text-zinc-400">
							<Clock className="h-3.5 w-3.5 text-amber-400" />
							On-Screen Duration:
						</span>

						<div className="flex flex-wrap items-center gap-1">
							{DURATION_PRESETS.map((preset) => {
								const isSelected =
									(preset.value === null && beat.overlayDurationSec == null) ||
									(preset.value !== null &&
										beat.overlayDurationSec === preset.value);
								return (
									<button
										key={preset.label}
										type="button"
										onClick={() =>
											void handleOverlayDurationPreset(preset.value)
										}
										className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
											isSelected
												? "border-amber-500/60 bg-amber-500/15 text-amber-200"
												: "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
										}`}
									>
										{preset.label}
									</button>
								);
							})}
						</div>

						<div className="flex items-center gap-2 pl-1">
							<label className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
								<span>Dur(s)</span>
								<input
									type="number"
									min={0.5}
									step={0.5}
									placeholder="Auto"
									value={overlayDurationDraft}
									onChange={(e) => setOverlayDurationDraft(e.target.value)}
									onBlur={() => void handleCommitOverlayDuration()}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											void handleCommitOverlayDuration();
										}
									}}
									className="w-16 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
								/>
							</label>

							<label className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
								<span>Delay(s)</span>
								<input
									type="number"
									min={0}
									step={0.5}
									value={overlayDelayDraft}
									onChange={(e) => setOverlayDelayDraft(e.target.value)}
									onBlur={() => void handleCommitOverlayDelay()}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											void handleCommitOverlayDelay();
										}
									}}
									className="w-16 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-100 focus:border-amber-500/60 focus:outline-none"
								/>
							</label>
						</div>
					</div>

					{/* Live Calculated Window Readout */}
					{overlayWindow ? (
						<div className="flex flex-wrap items-center gap-1.5 text-[11px]">
							<span className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 font-mono text-zinc-300">
								On screen: {formatFrameToTimecode(overlayWindow.from)} →{" "}
								{formatFrameToTimecode(overlayWindow.end)} (
								{(overlayWindow.durationInFrames / 30).toFixed(1)}s)
							</span>
							{overlayWindow.extendsPastBeat ? (
								<span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300">
									Holds past beat
								</span>
							) : null}
							{overlayWindow.clampedByNextOverlay ? (
								<span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
									Clamped by next cutaway
								</span>
							) : null}
						</div>
					) : null}
				</div>
			) : null}

			{/* Inline Nano Banana 3 Image Generation Panel */}
			{showAiPanel ||
			beat.visualSource === "AI_IMAGE" ||
			beat.visualSource === "GOOGLE_FLOW_HERO" ? (
				<div className="mt-4 space-y-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
							<Sparkles className="h-3.5 w-3.5" />
							Nano Banana 3 · 16:9 Documentary Still Generator
						</span>
						<div className="flex items-center gap-2">
							<select
								value={aiImageSize}
								onChange={(e) =>
									setAiImageSize(e.target.value as "1K" | "2K")
								}
								className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
							>
								<option value="1K">1K (Fast)</option>
								<option value="2K">2K (High Detail)</option>
							</select>
							<CopyButton text={aiPrompt} label="Copy Prompt" />
							<button
								type="button"
								disabled
								title="Phase 7 Motion/Animation workflow"
								className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-900/70 px-2.5 py-1 text-[10px] font-medium text-zinc-500"
							>
								<Wand2 className="h-3 w-3" />
								Animate (Motion) — Coming Soon
							</button>
						</div>
					</div>

					<div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
						<div className="flex flex-col gap-2.5 lg:col-span-7">
							<textarea
								rows={4}
								value={aiPrompt}
								onChange={(e) => setAiPrompt(e.target.value)}
								placeholder="Describe the 16:9 historical documentary scene (no text/words will be rendered in the image)..."
								className="w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
							/>
							<div className="flex items-center justify-between gap-2">
								<span className="text-[11px] text-zinc-500">
									Automatically wrapped in 35mm dark archival style · saved to
									Vercel Blob.
								</span>
								<button
									type="button"
									onClick={() => void handleGenerateAiImage()}
									disabled={generatingAi}
									className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
								>
									{generatingAi ? (
										<Loader2 className="h-3.5 w-3.5 animate-spin" />
									) : (
										<Sparkles className="h-3.5 w-3.5" />
									)}
									{generatingAi ? "Generating..." : "Generate 16:9 Still"}
								</button>
							</div>
						</div>

						<div className="lg:col-span-5">
							{beat.visualSource === "AI_IMAGE" && activeAssetUrl ? (
								// eslint-disable-next-line @next/next/no-img-element
								<img
									src={activeAssetUrl}
									alt={`Nano Banana 3 Beat ${beat.beatIndex}`}
									className="aspect-video w-full rounded-lg border border-zinc-800 bg-black object-cover"
								/>
							) : beat.visualSource === "GOOGLE_FLOW_HERO" && activeAssetUrl ? (
								<video
									src={activeAssetUrl}
									controls
									muted
									className="aspect-video w-full rounded-lg border border-zinc-800 bg-black"
								/>
							) : (
								<div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 text-xs text-zinc-500">
									Generated 16:9 still will appear here
								</div>
							)}
						</div>
					</div>
				</div>
			) : null}

			{/* Universal Image / MP4 Direct Vercel Blob Uploader */}
			{beat.visualSource === "UPLOADED_MEDIA" ||
			beat.visualSource === "GOOGLE_FLOW_HERO" ? (
				<div className="mt-4 grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 lg:grid-cols-2">
					<label
						onDragOver={(e) => e.preventDefault()}
						onDrop={(e) => {
							e.preventDefault();
							const dropped = e.dataTransfer.files?.[0];
							if (dropped) {
								void handleMediaUpload(dropped);
							}
						}}
						className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-6 text-center transition hover:border-amber-400 hover:bg-amber-500/10"
					>
						{uploading ? (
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
									Drop Image (`.jpg`/`.png`/`.webp`) or Video (`.mp4`/`.webm`)
									here
								</span>
								<span className="mt-0.5 text-[11px] text-zinc-500">
									Direct browser → Vercel Blob upload (up to 250 MB)
								</span>
							</>
						)}
						<input
							type="file"
							accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
							className="hidden"
							disabled={uploading}
							onChange={(e) => {
								const file = e.target.files?.[0];
								if (file) {
									void handleMediaUpload(file);
								}
							}}
						/>
					</label>

					{activeAssetUrl && !isBeatVideoAsset(beat) ? (
						// eslint-disable-next-line @next/next/no-img-element
						<img
							src={activeAssetUrl}
							alt={`Uploaded media for Beat ${beat.beatIndex}`}
							className="aspect-video w-full rounded-xl border border-zinc-800 bg-black object-cover"
						/>
					) : !activeAssetUrl ? (
						<div className="flex aspect-video items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950/60 text-xs text-zinc-500">
							No uploaded image or video yet
						</div>
					) : null}
				</div>
			) : null}

			{/* Video Start-Time Scrubber (for Archival Video or Uploaded Video) */}
			{showVideoScrubber && activeAssetUrl ? (
				<div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
							<Clock className="h-3.5 w-3.5 text-amber-400" />
							Video Start Offset (Skip Long Archival Intros)
						</span>
						<span className="font-mono text-[11px] text-zinc-400">
							Starts at{" "}
							<strong className="text-amber-300">
								{formatSecondsToTimecode(beat.mediaStartSeconds ?? 0)}
							</strong>{" "}
							({beat.mediaStartSeconds ?? 0}s)
						</span>
					</div>

					<div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
						<div className="lg:col-span-7">
							<video
								ref={videoPreviewRef}
								src={activeAssetUrl}
								controls
								muted
								className="aspect-video w-full rounded-lg border border-zinc-800 bg-black"
							/>
						</div>
						<div className="flex flex-col justify-center gap-3 lg:col-span-5">
							<label className="flex flex-col gap-1">
								<span className="text-[11px] text-zinc-400">
									Start At (seconds)
								</span>
								<div className="flex items-center gap-2">
									<input
										type="number"
										min={0}
										step={1}
										value={mediaStartDraft}
										onChange={(e) => setMediaStartDraft(e.target.value)}
										onBlur={() => {
											const parsed = Number.parseFloat(mediaStartDraft);
											if (Number.isFinite(parsed) && parsed >= 0) {
												void handleCommitMediaStart(parsed);
											}
										}}
										className="w-28 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-zinc-100 focus:border-amber-500/60 focus:outline-none"
									/>
									<button
										type="button"
										onClick={() => {
											const parsed = Number.parseFloat(mediaStartDraft);
											if (Number.isFinite(parsed) && parsed >= 0) {
												void handleCommitMediaStart(parsed);
											}
										}}
										className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-amber-500/50"
									>
										Apply
									</button>
								</div>
							</label>

							<button
								type="button"
								onClick={() => {
									const currentSec = videoPreviewRef.current?.currentTime ?? 0;
									void handleCommitMediaStart(Math.floor(currentSec));
								}}
								className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
							>
								<Clock className="h-3.5 w-3.5" />
								Use Current Video Time
							</button>
							<p className="text-[11px] text-zinc-500">
								Scrub the preview video past any title card (e.g. 01:00) and
								click above to lock the exact start offset for Remotion.
							</p>
						</div>
					</div>
				</div>
			) : null}

			{/* Archival Candidate Gallery */}
			{showArchivalGallery && beat.candidates.length > 0 ? (
				<div className="mt-4 space-y-2 border-t border-zinc-800/80 pt-4">
					<div className="flex items-center justify-between text-[11px] text-zinc-400">
						<span>
							Archival Candidates ({beat.candidates.length}) — click any item to
							select &amp; mirror to Vercel Blob
						</span>
					</div>

					<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
						{beat.candidates.map((cand) => {
							const isSelected = beat.selectedAssetUrl === cand.url;
							return (
								<button
									key={cand.url}
									type="button"
									onClick={() =>
										void handleSelectCandidate(cand.url, cand.mediaType)
									}
									className={`group overflow-hidden rounded-lg border text-left transition ${
										isSelected
											? "border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/60"
											: "border-zinc-800 bg-zinc-950/70 hover:border-zinc-600"
									}`}
								>
									<div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
										{cand.thumbnailUrl || cand.mediaType === "image" ? (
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
				</div>
			) : null}
		</div>
	);
}
