"use client";

import { useEffect, useMemo, useState } from "react";
import {
	AlertTriangle,
	AudioLines,
	CheckCircle2,
	Loader2,
	RefreshCw,
	Save,
	Video,
	Wand2,
} from "lucide-react";
import {
	HEYGEN_SINGLE_SCENE_MAX_CHARS,
	HEYGEN_STUDIO_CHUNK_MAX_CHARS,
	splitScriptIntoChunks,
} from "@/lib/services/scriptChunker";
import {
	formatSecondsToTimecode,
	type EpisodeDTO,
} from "@/types/episode";

interface TabHeyGenSyncProps {
	episode: EpisodeDTO;
	onEpisodeUpdated: (episode: EpisodeDTO) => void;
}

export function TabHeyGenSync({
	episode,
	onEpisodeUpdated,
}: TabHeyGenSyncProps) {
	const [cleanNarration, setCleanNarration] = useState(
		episode.pipeline.cleanNarrationText,
	);
	const [avatarId, setAvatarId] = useState(episode.heygen.avatarId ?? "");
	const [voiceId, setVoiceId] = useState(episode.heygen.voiceId ?? "");
	const [resanitize, setResanitize] = useState(false);

	const [saving, setSaving] = useState(false);
	const [triggeringHeyGen, setTriggeringHeyGen] = useState(false);
	const [syncingHeyGen, setSyncingHeyGen] = useState(false);
	const [aligning, setAligning] = useState<"full" | "realign" | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setCleanNarration(episode.pipeline.cleanNarrationText);
		setAvatarId(episode.heygen.avatarId ?? "");
		setVoiceId(episode.heygen.voiceId ?? "");
	}, [
		episode.pipeline.cleanNarrationText,
		episode.heygen.avatarId,
		episode.heygen.voiceId,
	]);

	const wordCount = useMemo(() => {
		const trimmed = cleanNarration.trim();
		return trimmed ? trimmed.split(/\s+/).length : 0;
	}, [cleanNarration]);

	const charCount = cleanNarration.trim().length;
	const studioSceneCount = useMemo(() => {
		if (charCount <= HEYGEN_SINGLE_SCENE_MAX_CHARS) return 1;
		return splitScriptIntoChunks(
			cleanNarration,
			HEYGEN_STUDIO_CHUNK_MAX_CHARS,
		).length;
	}, [charCount, cleanNarration]);

	const estRuntimeSeconds = Math.round((wordCount / 145) * 60);

	// Verify 30fps timeline integrity (zero gaps, zero overlaps, 0-start)
	const timelineIntegrity = useMemo(() => {
		if (episode.beats.length === 0) {
			return { aligned: false, totalFrames: 0, issue: "No beats generated yet." };
		}
		const sorted = [...episode.beats].sort((a, b) => a.beatIndex - b.beatIndex);
		if (sorted[0].startFrame !== 0 || sorted[0].endFrame <= 0) {
			return { aligned: false, totalFrames: 0, issue: "Beats not aligned yet." };
		}
		for (let i = 0; i < sorted.length; i++) {
			if (sorted[i].endFrame <= sorted[i].startFrame) {
				return {
					aligned: false,
					totalFrames: 0,
					issue: `Beat #${sorted[i].beatIndex} has zero duration.`,
				};
			}
			if (i > 0 && sorted[i].startFrame !== sorted[i - 1].endFrame) {
				return {
					aligned: false,
					totalFrames: 0,
					issue: `Gap/overlap between beat #${i - 1} and #${i}.`,
				};
			}
		}
		return {
			aligned: true,
			totalFrames: sorted[sorted.length - 1].endFrame,
			issue: null,
		};
	}, [episode.beats]);

	async function handleSaveNarration() {
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					pipeline: { cleanNarrationText: cleanNarration },
					heygen: {
						avatarId: avatarId.trim() || null,
						voiceId: voiceId.trim() || null,
					},
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to save narration");
			}
			onEpisodeUpdated(data.episode);
			setNotice("Saved clean narration & HeyGen settings.");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to save narration");
		} finally {
			setSaving(false);
		}
	}

	async function handleGenerateHeyGen() {
		setTriggeringHeyGen(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/heygen`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					avatarId: avatarId.trim() || undefined,
					voiceId: voiceId.trim() || undefined,
					cleanNarrationText: resanitize
						? undefined
						: cleanNarration.trim() || undefined,
					resanitize,
				}),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				videoId?: string;
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to trigger HeyGen generation");
			}
			onEpisodeUpdated(data.episode);
			setResanitize(false);
			setNotice(
				`HeyGen v3 job submitted (videoId: ${data.videoId ?? "pending"}). Use "Sync Status" locally or wait for the webhook.`,
			);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "HeyGen generation failed",
			);
		} finally {
			setTriggeringHeyGen(false);
		}
	}

	async function handleSyncHeyGen() {
		setSyncingHeyGen(true);
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/heygen`, {
				method: "GET",
				cache: "no-store",
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				heygenStatus?: { status: string };
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Failed to sync HeyGen status");
			}
			onEpisodeUpdated(data.episode);
			setNotice(
				`HeyGen status synced: ${data.heygenStatus?.status ?? data.episode.heygen.status}.`,
			);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to sync HeyGen status",
			);
		} finally {
			setSyncingHeyGen(false);
		}
	}

	async function handleAlign(realignOnly: boolean) {
		setAligning(realignOnly ? "realign" : "full");
		setError(null);
		setNotice(null);
		try {
			const res = await fetch(`/api/episodes/${episode._id}/align`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ realignOnly }),
			});
			const data = (await res.json()) as {
				episode?: EpisodeDTO;
				alignment?: {
					totalFrames: number;
					wordCount: number;
					matchedWordRatio: number;
					chaptersSynced: boolean;
				};
				error?: string;
			};
			if (!res.ok || !data.episode) {
				throw new Error(data.error || "Alignment failed");
			}
			onEpisodeUpdated(data.episode);
			const matchPct = Math.round(
				(data.alignment?.matchedWordRatio ?? 0) * 100,
			);
			setNotice(
				`Aligned ${data.episode.beats.length} beats across ${data.alignment?.totalFrames ?? 0} frames (${matchPct}% word match)${data.alignment?.chaptersSynced ? " and synced YouTube chapters." : "."}`,
			);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Alignment failed");
		} finally {
			setAligning(null);
		}
	}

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

			{/* Narration Editor & HeyGen Trigger */}
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
				<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5 lg:col-span-7">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 className="text-sm font-semibold text-zinc-100">
								Sanitized Narration for HeyGen TTS
							</h2>
							<div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
								<span>
									{wordCount.toLocaleString()} words ·{" "}
									{charCount.toLocaleString()} chars · Est. runtime{" "}
									<strong className="text-zinc-200">
										{formatSecondsToTimecode(estRuntimeSeconds)}
									</strong>
								</span>
								{charCount > HEYGEN_SINGLE_SCENE_MAX_CHARS ? (
									<span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
										Multi-scene Studio ({studioSceneCount} scenes)
									</span>
								) : null}
							</div>
						</div>
						<button
							type="button"
							onClick={() => void handleSaveNarration()}
							disabled={saving}
							className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
						>
							{saving ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Save className="h-3.5 w-3.5" />
							)}
							Save
						</button>
					</div>

					<textarea
						rows={16}
						value={cleanNarration}
						onChange={(e) => setCleanNarration(e.target.value)}
						placeholder="Clean narration text generated automatically after Step 3..."
						className="mt-3 w-full resize-y rounded-lg border border-zinc-800 bg-zinc-950/80 p-3.5 font-mono text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
					/>

					<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
						<label className="flex flex-col gap-1">
							<span className="text-[11px] font-medium text-zinc-400">
								Avatar ID Override (optional — defaults to env)
							</span>
							<input
								type="text"
								value={avatarId}
								onChange={(e) => setAvatarId(e.target.value)}
								placeholder="HEYGEN_DEFAULT_AVATAR_ID"
								className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
							/>
						</label>
						<label className="flex flex-col gap-1">
							<span className="text-[11px] font-medium text-zinc-400">
								Voice ID Override (optional — defaults to env)
							</span>
							<input
								type="text"
								value={voiceId}
								onChange={(e) => setVoiceId(e.target.value)}
								placeholder="HEYGEN_DEFAULT_VOICE_ID"
								className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
							/>
						</label>
					</div>

					<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
						<label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
							<input
								type="checkbox"
								checked={resanitize}
								onChange={(e) => setResanitize(e.target.checked)}
								className="rounded border-zinc-700 bg-zinc-900 accent-amber-500"
							/>
							Re-sanitize fresh from Step 3 script before sending
						</label>

						<div className="flex items-center gap-2">
							<button
								type="button"
								onClick={() => void handleSyncHeyGen()}
								disabled={syncingHeyGen || !episode.heygen.videoId}
								className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40"
							>
								<RefreshCw
									className={`h-3.5 w-3.5 ${syncingHeyGen ? "animate-spin" : ""}`}
								/>
								Sync Status
							</button>
							<button
								type="button"
								onClick={() => void handleGenerateHeyGen()}
								disabled={triggeringHeyGen}
								className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
							>
								{triggeringHeyGen ? (
									<Loader2 className="h-3.5 w-3.5 animate-spin" />
								) : (
									<Video className="h-3.5 w-3.5" />
								)}
								Generate HeyGen Avatar
							</button>
						</div>
					</div>
				</div>

				{/* Right Column: HeyGen Preview + Deepgram 30fps Alignment */}
				<div className="space-y-6 lg:col-span-5">
					{/* HeyGen Status & Video Player */}
					<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5">
						<div className="flex items-center justify-between">
							<h3 className="text-sm font-semibold text-zinc-100">
								HeyGen Avatar Master
							</h3>
							<span className="rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
								{episode.heygen.status}
							</span>
						</div>

						{episode.heygen.videoId ? (
							<p className="mt-1.5 font-mono text-[11px] text-zinc-500">
								videoId: {episode.heygen.videoId}
							</p>
						) : null}

						{episode.heygen.blobUrl ? (
							<div className="mt-3 space-y-2.5">
								<video
									src={episode.heygen.blobUrl}
									controls
									className="aspect-video w-full rounded-lg border border-zinc-800 bg-black"
								/>
								<div className="flex items-center justify-between text-[11px] text-zinc-400">
									<span className="inline-flex items-center gap-1 text-emerald-300">
										<CheckCircle2 className="h-3.5 w-3.5" />
										Mirrored in Vercel Blob
									</span>
									<span>
										Duration:{" "}
										<strong className="text-zinc-200">
											{formatSecondsToTimecode(episode.heygen.durationSeconds)}
										</strong>
									</span>
								</div>
							</div>
						) : (
							<div className="mt-3 flex aspect-video flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 p-4 text-center text-xs text-zinc-500">
								<Video className="mb-2 h-6 w-6 text-zinc-600" />
								{episode.heygen.status === "PENDING" ||
								episode.heygen.status === "PROCESSING"
									? "HeyGen is rendering your 1080p avatar video. Click Sync Status to check progress locally."
									: "Trigger HeyGen generation to produce the master narration video."}
							</div>
						)}
					</div>

					{/* Deepgram Nova-3 Transcription & 30fps Alignment */}
					<div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-5">
						<div className="flex items-center justify-between">
							<h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
								<AudioLines className="h-4 w-4 text-amber-400" />
								Deepgram Nova-3 · 30fps Alignment
							</h3>
						</div>
						<p className="mt-1 text-xs text-zinc-400">
							Extracts word-level millisecond timestamps from the Vercel Blob
							MP4, aligns all beats with zero gaps/overlaps, and syncs YouTube
							chapters.
						</p>

						<div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
							<div>
								<span className="text-[11px] text-zinc-500">
									Transcript Words
								</span>
								<p className="mt-0.5 font-semibold text-zinc-100">
									{episode.transcript.words.length.toLocaleString()}
								</p>
							</div>
							<div>
								<span className="text-[11px] text-zinc-500">Total Frames</span>
								<p className="mt-0.5 font-semibold text-zinc-100">
									{timelineIntegrity.totalFrames.toLocaleString()} (
									{formatSecondsToTimecode(timelineIntegrity.totalFrames / 30)})
								</p>
							</div>
						</div>

						{/* Timeline Integrity Verification Badge */}
						<div
							className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
								timelineIntegrity.aligned
									? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
									: "border-zinc-800 bg-zinc-950/60 text-zinc-400"
							}`}
						>
							{timelineIntegrity.aligned ? (
								<>
									<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
									<span>
										Zero gaps · Zero overlaps · Chapters synced to 30fps
									</span>
								</>
							) : (
								<>
									<AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
									<span>{timelineIntegrity.issue}</span>
								</>
							)}
						</div>

						<div className="mt-4 flex flex-wrap items-center gap-2">
							<button
								type="button"
								onClick={() => void handleAlign(false)}
								disabled={aligning !== null || !episode.heygen.blobUrl}
								className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
							>
								{aligning === "full" ? (
									<Loader2 className="h-3.5 w-3.5 animate-spin" />
								) : (
									<Wand2 className="h-3.5 w-3.5" />
								)}
								Transcribe & Align Beats (30fps)
							</button>

							{episode.transcript.words.length > 0 ? (
								<button
									type="button"
									onClick={() => void handleAlign(true)}
									disabled={aligning !== null}
									className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-50"
								>
									{aligning === "realign" ? (
										<Loader2 className="h-3.5 w-3.5 animate-spin" />
									) : (
										<RefreshCw className="h-3.5 w-3.5" />
									)}
									Re-align Only
								</button>
							) : null}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
