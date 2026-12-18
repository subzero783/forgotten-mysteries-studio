import mongoose, { Schema, type Document, type Model } from "mongoose";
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

export interface ITranscriptWord {
	word: string;
	startMs: number;
	endMs: number;
}

export interface IEpisodeBeat {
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
	mediaStartSeconds: number;
	uploadedMediaType: "image" | "video" | null;
	overlayStartOffsetSec: number;
	overlayDurationSec: number | null;
	startFrame: number;
	endFrame: number;
}

export interface IEpisodePipeline {
	step1ResearchBrief: string;
	step2Outline: string;
	step3FullScript: string;
	cleanNarrationText: string;
	step5Metadata: Step5Metadata | null;
}

export interface IEpisodeHeyGen {
	videoId: string | null;
	avatarId: string | null;
	voiceId: string | null;
	status: "IDLE" | "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
	videoUrl: string | null;
	blobUrl: string | null;
	durationSeconds: number | null;
	error: string | null;
}

export interface IEpisodeTranscript {
	provider: "deepgram" | null;
	fullText: string;
	words: ITranscriptWord[];
}

export interface IEpisodeRender {
	sandboxId: string | null;
	cmdId: string | null;
	progress: number;
	stage: "IDLE" | "STARTING" | "RENDERING" | "DONE" | "ERROR" | "EXPIRED";
	outputBlobUrl: string | null;
	error: string | null;
	startedAt: Date | null;
	completedAt: Date | null;
}

export interface IEpisode {
	title: string;
	topic: string;
	relatedVideoTopic: string;
	sourceText: string;
	status: EpisodeStatus;
	lastError: string | null;
	pipeline: IEpisodePipeline;
	heygen: IEpisodeHeyGen;
	transcript: IEpisodeTranscript;
	beats: IEpisodeBeat[];
	render: IEpisodeRender;
	createdAt: Date;
	updatedAt: Date;
}

export interface IEpisodeDocument extends IEpisode, Document {}

const ArchivalSearchSchema = new Schema<ArchivalSearch>(
	{
		primaryQuery: { type: String, required: true },
		fallbackQuery: { type: String, required: true },
		preferredRepo: {
			type: String,
			enum: ["INTERNET_ARCHIVE", "WIKIMEDIA", "LOC", "PIXABAY", "ANY"],
			required: true,
		},
	},
	{ _id: false },
);

const GoogleFlowSchema = new Schema<GoogleFlowPrompt>(
	{
		imagePrompt: { type: String, required: true },
		animationPrompt: { type: String, required: true },
	},
	{ _id: false },
);

const ArchivalCandidateSchema = new Schema<ArchivalCandidate>(
	{
		url: { type: String, required: true },
		thumbnailUrl: { type: String, default: "" },
		sourceRepo: { type: String, required: true },
		title: { type: String, default: "" },
		mediaType: { type: String, enum: ["image", "video"], required: true },
		attribution: { type: String, default: "" },
	},
	{ _id: false },
);

const BeatSchema = new Schema<IEpisodeBeat>(
	{
		beatIndex: { type: Number, required: true },
		sectionName: { type: String, required: true },
		narratorText: { type: String, required: true },
		sfxCue: { type: String, default: null },
		mood: { type: String, required: true },
		visualSource: {
			type: String,
			enum: [
				"AVATAR",
				"ARCHIVAL_VIDEO",
				"ARCHIVAL_IMAGE",
				"UPLOADED_MEDIA",
				"AI_IMAGE",
				"GOOGLE_FLOW_HERO",
			],
			required: true,
		},
		avatarLayout: {
			type: String,
			enum: ["FULLSCREEN", "PIP_CORNER", "NONE"],
			required: true,
		},
		lowerThirdText: { type: String, default: null },
		archivalSearch: { type: ArchivalSearchSchema, default: null },
		kenBurnsMotion: {
			type: String,
			enum: [
				"SLOW_ZOOM_IN",
				"SLOW_ZOOM_OUT",
				"PAN_LEFT",
				"PAN_RIGHT",
				"STATIC",
			],
			default: "STATIC",
		},
		googleFlow: { type: GoogleFlowSchema, default: null },
		candidates: { type: [ArchivalCandidateSchema], default: [] },
		selectedAssetUrl: { type: String, default: null },
		cachedBlobUrl: { type: String, default: null },
		mediaStartSeconds: { type: Number, default: 0 },
		uploadedMediaType: {
			type: String,
			enum: ["image", "video", null],
			default: null,
		},
		overlayStartOffsetSec: { type: Number, default: 0 },
		overlayDurationSec: { type: Number, default: null },
		startFrame: { type: Number, default: 0 },
		endFrame: { type: Number, default: 0 },
	},
	{ _id: false },
);

const TranscriptWordSchema = new Schema<ITranscriptWord>(
	{
		word: { type: String, required: true },
		startMs: { type: Number, required: true },
		endMs: { type: Number, required: true },
	},
	{ _id: false },
);

const Step5ABPairSchema = new Schema(
	{
		title: { type: String, required: true },
		thumbnailText: { type: String, required: true },
		thumbnailConcept: { type: String, default: undefined },
	},
	{ _id: false },
);

const Step5ChapterSchema = new Schema(
	{
		timestamp: { type: String, required: true },
		label: { type: String, required: true },
	},
	{ _id: false },
);

const Step5MetadataSchema = new Schema<Step5Metadata>(
	{
		abPairs: { type: [Step5ABPairSchema], required: true },
		backupTitles: { type: [String], required: true },
		description: { type: String, required: true },
		chapters: { type: [Step5ChapterSchema], required: true },
		tags: { type: [String], required: true },
		thumbnailPrompt: { type: String, required: true },
	},
	{ _id: false },
);

const EpisodeSchema = new Schema<IEpisodeDocument>(
	{
		title: { type: String, required: true, trim: true, index: true },
		topic: { type: String, required: true, trim: true },
		relatedVideoTopic: { type: String, default: "", trim: true },
		sourceText: { type: String, required: true },
		status: {
			type: String,
			enum: [
				"DRAFT",
				"SCRIPTED",
				"AVATAR_PENDING",
				"AVATAR_READY",
				"ASSETS_REVIEW",
				"RENDERING",
				"COMPLETED",
				"FAILED",
			],
			default: "DRAFT",
			index: true,
		},
		lastError: { type: String, default: null },
		pipeline: {
			step1ResearchBrief: { type: String, default: "" },
			step2Outline: { type: String, default: "" },
			step3FullScript: { type: String, default: "" },
			cleanNarrationText: { type: String, default: "" },
			step5Metadata: { type: Step5MetadataSchema, default: null },
		},
		heygen: {
			videoId: { type: String, default: null },
			avatarId: { type: String, default: null },
			voiceId: { type: String, default: null },
			status: {
				type: String,
				enum: ["IDLE", "PENDING", "PROCESSING", "COMPLETED", "FAILED"],
				default: "IDLE",
			},
			videoUrl: { type: String, default: null },
			blobUrl: { type: String, default: null },
			durationSeconds: { type: Number, default: null },
			error: { type: String, default: null },
		},
		transcript: {
			provider: { type: String, enum: ["deepgram", null], default: null },
			fullText: { type: String, default: "" },
			words: { type: [TranscriptWordSchema], default: [] },
		},
		beats: { type: [BeatSchema], default: [] },
		render: {
			sandboxId: { type: String, default: null },
			cmdId: { type: String, default: null },
			progress: { type: Number, default: 0 },
			stage: {
				type: String,
				enum: ["IDLE", "STARTING", "RENDERING", "DONE", "ERROR", "EXPIRED"],
				default: "IDLE",
			},
			outputBlobUrl: { type: String, default: null },
			error: { type: String, default: null },
			startedAt: { type: Date, default: null },
			completedAt: { type: Date, default: null },
		},
	},
	{
		timestamps: true,
	},
);

EpisodeSchema.index(
	{ "heygen.videoId": 1 },
	{
		unique: true,
		partialFilterExpression: { "heygen.videoId": { $type: "string" } },
	},
);

export const Episode: Model<IEpisodeDocument> =
	(mongoose.models.Episode as Model<IEpisodeDocument> | undefined) ??
	mongoose.model<IEpisodeDocument>("Episode", EpisodeSchema);
