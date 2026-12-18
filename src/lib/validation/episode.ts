import { z } from "zod";
import {
	ArchivalCandidateSchema,
	ArchivalSearchSchema,
	AvatarLayoutSchema,
	GoogleFlowPromptSchema,
	KenBurnsMotionSchema,
	Step5MetadataSchema,
	VisualSourceSchema,
} from "./pipeline";

export const ObjectIdSchema = z
	.string()
	.regex(/^[0-9a-fA-F]{24}$/, "Invalid MongoDB ObjectId");

export const EpisodeStatusSchema = z.enum([
	"DRAFT",
	"SCRIPTED",
	"AVATAR_PENDING",
	"AVATAR_READY",
	"ASSETS_REVIEW",
	"RENDERING",
	"COMPLETED",
	"FAILED",
]);
export type EpisodeStatus = z.infer<typeof EpisodeStatusSchema>;

export const CreateEpisodeSchema = z.object({
	title: z.string().trim().min(1, "Title is required").max(200),
	topic: z.string().trim().min(1, "Topic is required").max(500),
	relatedVideoTopic: z.string().trim().max(500).optional().default(""),
	sourceText: z
		.string()
		.trim()
		.min(20, "Source text must contain at least 20 characters"),
});
export type CreateEpisodeInput = z.infer<typeof CreateEpisodeSchema>;

export const BeatUpdateSchema = z.object({
	beatIndex: z.number().int().nonnegative(),
	sectionName: z.string().trim().min(1).optional(),
	narratorText: z.string().trim().min(1).optional(),
	sfxCue: z.string().trim().nullable().optional(),
	mood: z.string().trim().min(1).optional(),
	visualSource: VisualSourceSchema.optional(),
	avatarLayout: AvatarLayoutSchema.optional(),
	lowerThirdText: z.string().trim().nullable().optional(),
	archivalSearch: ArchivalSearchSchema.nullable().optional(),
	kenBurnsMotion: KenBurnsMotionSchema.optional(),
	googleFlow: GoogleFlowPromptSchema.nullable().optional(),
	candidates: z.array(ArchivalCandidateSchema).optional(),
	selectedAssetUrl: z.string().url().nullable().optional(),
	cachedBlobUrl: z.string().url().nullable().optional(),
	mediaStartSeconds: z.number().min(0).optional(),
	uploadedMediaType: z.enum(["image", "video"]).nullable().optional(),
	overlayStartOffsetSec: z.number().min(0).optional(),
	overlayDurationSec: z.number().positive().nullable().optional(),
	startFrame: z.number().int().nonnegative().optional(),
	endFrame: z.number().int().nonnegative().optional(),
});
export type BeatUpdateInput = z.infer<typeof BeatUpdateSchema>;

export const UpdateEpisodeSchema = z
	.object({
		title: z.string().trim().min(1).max(200).optional(),
		topic: z.string().trim().min(1).max(500).optional(),
		relatedVideoTopic: z.string().trim().max(500).optional(),
		sourceText: z.string().trim().min(20).optional(),
		status: EpisodeStatusSchema.optional(),
		pipeline: z
			.object({
				step1ResearchBrief: z.string().optional(),
				step2Outline: z.string().optional(),
				step3FullScript: z.string().optional(),
				cleanNarrationText: z.string().optional(),
				step5Metadata: Step5MetadataSchema.nullable().optional(),
			})
			.optional(),
		heygen: z
			.object({
				avatarId: z.string().trim().nullable().optional(),
				voiceId: z.string().trim().nullable().optional(),
			})
			.optional(),
		beatUpdate: BeatUpdateSchema.optional(),
		bulkBeatAction: z
			.enum(["SET_ALL_STATIC", "RESET_ALL_AVATAR"])
			.optional(),
	})
	.refine((data) => Object.keys(data).length > 0, {
		message: "At least one field must be provided for update",
	});
export type UpdateEpisodeInput = z.infer<typeof UpdateEpisodeSchema>;
