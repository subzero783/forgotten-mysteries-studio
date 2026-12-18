import type { EpisodeStatus } from "@/lib/validation/episode";
import type {
	ArchivalCandidate,
	ArchivalSearch,
	AvatarLayout,
	GoogleFlowPrompt,
	KenBurnsMotion,
	Step5Metadata,
	VisualSource,
} from "@/lib/validation/pipeline";

export type {
	ArchivalCandidate,
	ArchivalSearch,
	AvatarLayout,
	EpisodeStatus,
	GoogleFlowPrompt,
	KenBurnsMotion,
	Step5Metadata,
	VisualSource,
};

export interface TranscriptWordDTO {
	word: string;
	startMs: number;
	endMs: number;
}

export interface EpisodeBeatDTO {
	beatIndex: number;
	sectionName: string;
	narratorText: string;
	sfxCue: string | null;
	mood: string;
	visualSource: VisualSource;
	avatarLayout: AvatarLayout;
	lowerThirdText: string | null;
	archivalSearch: ArchivalSearch | null;
	kenBurnsMotion: KenBurnsMotion;
	googleFlow: GoogleFlowPrompt | null;
	candidates: ArchivalCandidate[];
	selectedAssetUrl: string | null;
	cachedBlobUrl: string | null;
	mediaStartSeconds?: number;
	uploadedMediaType?: "image" | "video" | null;
	overlayStartOffsetSec?: number;
	overlayDurationSec?: number | null;
	startFrame: number;
	endFrame: number;
}

export interface EpisodeDTO {
	_id: string;
	title: string;
	topic: string;
	relatedVideoTopic: string;
	sourceText: string;
	status: EpisodeStatus;
	lastError: string | null;
	pipeline: {
		step1ResearchBrief: string;
		step2Outline: string;
		step3FullScript: string;
		cleanNarrationText: string;
		step5Metadata: Step5Metadata | null;
	};
	heygen: {
		videoId: string | null;
		avatarId: string | null;
		voiceId: string | null;
		status: "IDLE" | "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
		videoUrl: string | null;
		blobUrl: string | null;
		durationSeconds: number | null;
		error: string | null;
	};
	transcript: {
		provider: "deepgram" | null;
		fullText: string;
		words: TranscriptWordDTO[];
	};
	beats: EpisodeBeatDTO[];
	render: {
		sandboxId: string | null;
		cmdId: string | null;
		progress: number;
		stage: "IDLE" | "STARTING" | "RENDERING" | "DONE" | "ERROR" | "EXPIRED";
		outputBlobUrl: string | null;
		error: string | null;
		startedAt: string | null;
		completedAt: string | null;
	};
	createdAt: string;
	updatedAt: string;
}

export interface EpisodeSummaryDTO {
	_id: string;
	title: string;
	topic: string;
	relatedVideoTopic: string;
	status: EpisodeStatus;
	lastError: string | null;
	heygen: {
		status: "IDLE" | "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
		durationSeconds: number | null;
	};
	render: {
		stage: "IDLE" | "STARTING" | "RENDERING" | "DONE" | "ERROR" | "EXPIRED";
		progress: number;
		outputBlobUrl: string | null;
	};
	beatCount: number;
	createdAt: string;
	updatedAt: string;
}

export const PIPELINE_STAGES: EpisodeStatus[] = [
	"DRAFT",
	"SCRIPTED",
	"AVATAR_PENDING",
	"AVATAR_READY",
	"ASSETS_REVIEW",
	"RENDERING",
	"COMPLETED",
];

export const STATUS_LABEL: Record<EpisodeStatus, string> = {
	DRAFT: "Draft",
	SCRIPTED: "Scripted",
	AVATAR_PENDING: "Avatar Pending",
	AVATAR_READY: "Avatar Ready",
	ASSETS_REVIEW: "Assets Review",
	RENDERING: "Rendering",
	COMPLETED: "Completed",
	FAILED: "Failed",
};

export function formatSecondsToTimecode(seconds: number | null | undefined): string {
	if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
		return "—";
	}
	const whole = Math.floor(seconds);
	const mins = Math.floor(whole / 60);
	const secs = whole % 60;
	return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatFrameToTimecode(frame: number, fps = 30): string {
	const totalSeconds = Math.max(0, Math.floor(frame / fps));
	const mins = Math.floor(totalSeconds / 60);
	const secs = totalSeconds % 60;
	return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
