import { z } from "zod";
import { ObjectIdSchema } from "./episode";
import {
	AvatarLayoutSchema,
	KenBurnsMotionSchema,
	VisualSourceSchema,
} from "./pipeline";

export const DOCUMENTARY_COMPOSITION_ID = "ForgottenMysteriesDoc";
export const DOCUMENTARY_FPS = 30;
export const DOCUMENTARY_WIDTH = 1920;
export const DOCUMENTARY_HEIGHT = 1080;

export const DocumentaryBeatPropSchema = z.object({
	beatIndex: z.number().int().nonnegative(),
	sectionName: z.string(),
	narratorText: z.string(),
	sfxCue: z.string().nullable(),
	mood: z.string(),
	visualSource: VisualSourceSchema,
	avatarLayout: AvatarLayoutSchema,
	lowerThirdText: z.string().nullable(),
	kenBurnsMotion: KenBurnsMotionSchema.default("STATIC"),
	selectedAssetUrl: z.string().url().nullable(),
	cachedBlobUrl: z.string().url().nullable(),
	mediaType: z.enum(["image", "video"]).optional(),
	mediaStartSeconds: z.number().min(0).optional().default(0),
	overlayStartOffsetSec: z.number().min(0).optional().default(0),
	overlayDurationSec: z.number().positive().nullable().optional().default(null),
	startFrame: z.number().int().nonnegative(),
	endFrame: z.number().int().positive(),
});
export type DocumentaryBeatProp = z.infer<typeof DocumentaryBeatPropSchema>;

export const DocumentaryPropsSchema = z.object({
	episodeId: z.string().min(1),
	title: z.string().min(1),
	fps: z.literal(30),
	durationSeconds: z.number().nonnegative().optional(),
	heygenBlobUrl: z.string().url(),
	ambientAudioUrl: z.string().url().nullable().optional(),
	sfxMap: z.record(z.string(), z.string()).optional(),
	beats: z.array(DocumentaryBeatPropSchema).min(1),
});
export type DocumentaryProps = z.infer<typeof DocumentaryPropsSchema>;

// Alias retained for backwards compatibility
export const DocumentaryCompositionPropsSchema = DocumentaryPropsSchema;
export type DocumentaryCompositionProps = DocumentaryProps;

export const StartRenderRequestSchema = z.object({
	episodeId: ObjectIdSchema,
});
export type StartRenderRequest = z.infer<typeof StartRenderRequestSchema>;

export const RenderProgressQuerySchema = z.object({
	episodeId: ObjectIdSchema,
});
export type RenderProgressQuery = z.infer<typeof RenderProgressQuerySchema>;

/**
 * Calculates the composition durationInFrames from aligned beats,
 * falling back to Math.max(30, Math.ceil(durationSeconds * 30)).
 */
export function calculateDocumentaryDurationInFrames(
	props: Pick<DocumentaryProps, "beats" | "durationSeconds">,
): number {
	const lastBeatEnd = props.beats.reduce(
		(maxEnd, beat) => (beat.endFrame > maxEnd ? beat.endFrame : maxEnd),
		0,
	);
	if (lastBeatEnd > 0) {
		return lastBeatEnd;
	}
	const fallbackSeconds =
		typeof props.durationSeconds === "number" &&
		Number.isFinite(props.durationSeconds) &&
		props.durationSeconds > 0
			? props.durationSeconds
			: 1;
	return Math.max(30, Math.ceil(fallbackSeconds * DOCUMENTARY_FPS));
}

export interface ReadinessEpisodeInput {
	_id?: unknown;
	title: string;
	heygen: {
		blobUrl: string | null;
		durationSeconds: number | null;
	};
	beats: Array<{
		beatIndex: number;
		sectionName: string;
		narratorText: string;
		sfxCue: string | null;
		mood: string;
		visualSource:
			| "AVATAR"
			| "ARCHIVAL_VIDEO"
			| "ARCHIVAL_IMAGE"
			| "UPLOADED_MEDIA"
			| "AI_IMAGE"
			| "GOOGLE_FLOW_HERO";
		avatarLayout: "FULLSCREEN" | "PIP_CORNER" | "NONE";
		lowerThirdText: string | null;
		kenBurnsMotion:
			| "SLOW_ZOOM_IN"
			| "SLOW_ZOOM_OUT"
			| "PAN_LEFT"
			| "PAN_RIGHT"
			| "STATIC";
		candidates?: Array<{ url: string; mediaType: "image" | "video" }>;
		selectedAssetUrl: string | null;
		cachedBlobUrl: string | null;
		mediaStartSeconds?: number;
		uploadedMediaType?: "image" | "video" | null;
		overlayStartOffsetSec?: number;
		overlayDurationSec?: number | null;
		startFrame: number;
		endFrame: number;
	}>;
}

export interface EpisodeRenderReadinessResult {
	ready: boolean;
	issues: string[];
	uncachedArchivalBeatIndices: number[];
}

function isHttpsUrl(value: string | null | undefined): value is string {
	if (!value) return false;
	try {
		return new URL(value).protocol === "https:";
	} catch {
		return false;
	}
}

/**
 * Validates that an episode is completely ready for Remotion rendering:
 * - HeyGen Blob URL exists
 * - Beats are aligned with contiguous 30fps frames (0-start, zero gaps/overlaps)
 * - Every ARCHIVAL_* and GOOGLE_FLOW_HERO beat has a selected asset
 * Also reports which archival beats still need pre-flight mirroring to Vercel Blob.
 */
export function validateEpisodeRenderReadiness(
	episode: ReadinessEpisodeInput,
): EpisodeRenderReadinessResult {
	const issues: string[] = [];
	const uncachedArchivalBeatIndices: number[] = [];

	if (!isHttpsUrl(episode.heygen.blobUrl)) {
		issues.push(
			"HeyGen avatar video is not mirrored to Vercel Blob yet (heygen.blobUrl missing).",
		);
	}

	if (!episode.beats || episode.beats.length === 0) {
		issues.push("Episode has no Step 4 visual beats.");
		return { ready: false, issues, uncachedArchivalBeatIndices };
	}

	const sortedBeats = [...episode.beats].sort(
		(a, b) => a.beatIndex - b.beatIndex,
	);

	if (sortedBeats[0].startFrame !== 0) {
		issues.push(
			`Beat 0 must start at frame 0 (found startFrame=${sortedBeats[0].startFrame}). Run alignment first.`,
		);
	}

	for (let i = 0; i < sortedBeats.length; i++) {
		const beat = sortedBeats[i];
		if (beat.endFrame <= beat.startFrame) {
			issues.push(
				`Beat #${beat.beatIndex} has invalid frame range (${beat.startFrame}..${beat.endFrame}). Run alignment first.`,
			);
		}
		if (i > 0 && beat.startFrame !== sortedBeats[i - 1].endFrame) {
			issues.push(
				`Frame gap/overlap detected between beat #${sortedBeats[i - 1].beatIndex} (endFrame=${sortedBeats[i - 1].endFrame}) and beat #${beat.beatIndex} (startFrame=${beat.startFrame}).`,
			);
		}

		const effectiveAsset = beat.cachedBlobUrl ?? beat.selectedAssetUrl;
		if (beat.visualSource === "AVATAR") {
			// Avatar-only beats never require an external visual asset
		} else if (beat.visualSource === "GOOGLE_FLOW_HERO") {
			if (!isHttpsUrl(effectiveAsset)) {
				issues.push(
					`Google Flow Hero beat #${beat.beatIndex} ("${beat.sectionName}") is missing an uploaded .mp4 clip.`,
				);
			}
		} else if (beat.visualSource === "UPLOADED_MEDIA") {
			if (!isHttpsUrl(effectiveAsset)) {
				issues.push(
					`Uploaded Media beat #${beat.beatIndex} ("${beat.sectionName}") is missing an uploaded image or video.`,
				);
			}
		} else if (beat.visualSource === "AI_IMAGE") {
			if (!isHttpsUrl(effectiveAsset)) {
				issues.push(
					`AI Image beat #${beat.beatIndex} ("${beat.sectionName}") has no generated Nano Banana 3 image yet.`,
				);
			}
		} else if (
			beat.visualSource === "ARCHIVAL_IMAGE" ||
			beat.visualSource === "ARCHIVAL_VIDEO"
		) {
			if (!isHttpsUrl(effectiveAsset)) {
				issues.push(
					`Archival beat #${beat.beatIndex} ("${beat.sectionName}") has no selected asset URL.`,
				);
			} else if (
				!isHttpsUrl(beat.cachedBlobUrl) &&
				isHttpsUrl(beat.selectedAssetUrl)
			) {
				uncachedArchivalBeatIndices.push(beat.beatIndex);
			}
		}
	}

	return {
		ready: issues.length === 0,
		issues,
		uncachedArchivalBeatIndices,
	};
}

function inferBeatMediaType(
	beat: ReadinessEpisodeInput["beats"][number],
): "image" | "video" {
	if (beat.uploadedMediaType === "video" || beat.uploadedMediaType === "image") {
		return beat.uploadedMediaType;
	}
	if (beat.visualSource === "GOOGLE_FLOW_HERO") return "video";
	const url = beat.cachedBlobUrl ?? beat.selectedAssetUrl ?? "";
	const matchedCandidate = beat.candidates?.find(
		(c) => c.url === beat.selectedAssetUrl,
	);
	if (matchedCandidate) return matchedCandidate.mediaType;

	const lower = url.toLowerCase();
	if (lower.includes(".mp4") || lower.includes(".webm") || lower.includes(".mov")) {
		return "video";
	}
	if (beat.visualSource === "AI_IMAGE") {
		return "image";
	}
	if (beat.visualSource === "ARCHIVAL_VIDEO") {
		// LoC/Wikimedia may serve high-res stills even when Step 4 requested video
		if (
			lower.includes(".jpg") ||
			lower.includes(".jpeg") ||
			lower.includes(".png") ||
			lower.includes(".webp")
		) {
			return "image";
		}
		return "video";
	}
	return "image";
}

/**
 * Builds Zod-validated DocumentaryProps from an Episode document for both
 * @remotion/player and @remotion/vercel rendering.
 */
export function buildDocumentaryPropsFromEpisode(
	episode: ReadinessEpisodeInput,
	options?: {
		ambientAudioUrl?: string | null;
		sfxMap?: Record<string, string>;
	},
): DocumentaryProps {
	const sortedBeats = [...episode.beats].sort(
		(a, b) => a.beatIndex - b.beatIndex,
	);

	const rawProps = {
		episodeId: String(episode._id ?? "preview"),
		title: episode.title,
		fps: 30 as const,
		durationSeconds: episode.heygen.durationSeconds ?? undefined,
		heygenBlobUrl: episode.heygen.blobUrl ?? "",
		ambientAudioUrl: options?.ambientAudioUrl ?? null,
		sfxMap: options?.sfxMap,
		beats: sortedBeats.map((beat) => ({
			beatIndex: beat.beatIndex,
			sectionName: beat.sectionName,
			narratorText: beat.narratorText,
			sfxCue: beat.sfxCue,
			mood: beat.mood,
			visualSource: beat.visualSource,
			avatarLayout: beat.avatarLayout,
			lowerThirdText: beat.lowerThirdText,
			kenBurnsMotion: beat.kenBurnsMotion ?? "STATIC",
			selectedAssetUrl: beat.selectedAssetUrl,
			cachedBlobUrl: beat.cachedBlobUrl,
			mediaType: inferBeatMediaType(beat),
			mediaStartSeconds: beat.mediaStartSeconds ?? 0,
			overlayStartOffsetSec: beat.overlayStartOffsetSec ?? 0,
			overlayDurationSec: beat.overlayDurationSec ?? null,
			startFrame: beat.startFrame,
			endFrame: beat.endFrame,
		})),
	};

	return DocumentaryPropsSchema.parse(rawProps);
}

export interface OverlayTimingBeat {
	beatIndex: number;
	visualSource: string;
	avatarLayout: string;
	selectedAssetUrl: string | null;
	cachedBlobUrl: string | null;
	overlayStartOffsetSec?: number;
	overlayDurationSec?: number | null;
	startFrame: number;
	endFrame: number;
}

export interface ResolvedOverlayWindow<T extends OverlayTimingBeat = DocumentaryBeatProp> {
	beatIndex: number;
	from: number;
	end: number;
	durationInFrames: number;
	extendsPastBeat: boolean;
	clampedByNextOverlay: boolean;
	beat: T;
}

/**
 * Deterministically resolves the exact on-screen frame window [from, end) for every
 * non-Avatar beat that has an assigned visual asset:
 * - Applies optional `overlayStartOffsetSec` start delay from `beat.startFrame`.
 * - Uses `overlayDurationSec` when positive, otherwise matches `beat.endFrame`.
 * - Clamps `end` to the next non-Avatar overlay's `from` (and `totalFrames`) so an
 *   extended visual smoothly holds across following AVATAR beats without overlapping
 *   the next non-Avatar cutaway.
 */
export function resolveOverlayWindows<T extends OverlayTimingBeat>(
	beats: ReadonlyArray<T>,
	totalFrames: number,
	fps = DOCUMENTARY_FPS,
	options?: { includeWithoutAsset?: boolean },
): ResolvedOverlayWindow<T>[] {
	if (beats.length === 0 || totalFrames <= 0) {
		return [];
	}

	const includeWithoutAsset = options?.includeWithoutAsset ?? false;

	const overlayBeats = [...beats]
		.filter((beat) => {
			if (beat.visualSource === "AVATAR" || beat.avatarLayout === "FULLSCREEN") {
				return false;
			}
			if (includeWithoutAsset) return true;
			return Boolean(beat.cachedBlobUrl ?? beat.selectedAssetUrl);
		})
		.sort((a, b) =>
			a.startFrame !== b.startFrame
				? a.startFrame - b.startFrame
				: a.beatIndex - b.beatIndex,
		);

	if (overlayBeats.length === 0) {
		return [];
	}

	const withFrom = overlayBeats.map((beat) => {
		const offsetFrames = Math.max(
			0,
			Math.round((beat.overlayStartOffsetSec ?? 0) * fps),
		);
		const from = Math.min(
			Math.max(0, totalFrames - 1),
			Math.max(0, beat.startFrame + offsetFrames),
		);
		return { beat, from };
	});

	// Keep order monotonic by effective `from` in case a start delay pushed a beat later
	withFrom.sort((a, b) =>
		a.from !== b.from ? a.from - b.from : a.beat.beatIndex - b.beat.beatIndex,
	);

	return withFrom.map(({ beat, from }, idx) => {
		const desiredEnd =
			beat.overlayDurationSec != null && beat.overlayDurationSec > 0
				? from + Math.round(beat.overlayDurationSec * fps)
				: beat.endFrame;

		const nextOverlayFrom =
			idx + 1 < withFrom.length ? withFrom[idx + 1].from : totalFrames;

		const clampedByNextOverlay =
			idx + 1 < withFrom.length && desiredEnd > nextOverlayFrom;

		const clampedEnd = Math.min(desiredEnd, nextOverlayFrom, totalFrames);
		const end = Math.min(totalFrames, Math.max(from + 1, clampedEnd));
		const durationInFrames = Math.max(1, end - from);
		const extendsPastBeat = end > beat.endFrame;

		return {
			beatIndex: beat.beatIndex,
			from,
			end,
			durationInFrames,
			extendsPastBeat,
			clampedByNextOverlay,
			beat,
		};
	});
}
