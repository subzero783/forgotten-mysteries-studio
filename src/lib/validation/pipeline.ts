import { z } from "zod";

export const VisualSourceSchema = z.enum([
	"AVATAR",
	"ARCHIVAL_VIDEO",
	"ARCHIVAL_IMAGE",
	"UPLOADED_MEDIA",
	"AI_IMAGE",
	"GOOGLE_FLOW_HERO",
]);
export type VisualSource = z.infer<typeof VisualSourceSchema>;

export const AvatarLayoutSchema = z.enum(["FULLSCREEN", "PIP_CORNER", "NONE"]);
export type AvatarLayout = z.infer<typeof AvatarLayoutSchema>;

export const KenBurnsMotionSchema = z.enum([
	"SLOW_ZOOM_IN",
	"SLOW_ZOOM_OUT",
	"PAN_LEFT",
	"PAN_RIGHT",
	"STATIC",
]);
export type KenBurnsMotion = z.infer<typeof KenBurnsMotionSchema>;

export const PreferredRepoSchema = z.enum([
	"INTERNET_ARCHIVE",
	"WIKIMEDIA",
	"LOC",
	"PIXABAY",
	"ANY",
]);
export type PreferredRepo = z.infer<typeof PreferredRepoSchema>;

export const ArchivalSearchSchema = z.object({
	primaryQuery: z.string().trim().min(1),
	fallbackQuery: z.string().trim().min(1),
	preferredRepo: PreferredRepoSchema,
});
export type ArchivalSearch = z.infer<typeof ArchivalSearchSchema>;

export const GoogleFlowPromptSchema = z.object({
	imagePrompt: z.string().trim().min(1),
	animationPrompt: z.string().trim().min(1),
});
export type GoogleFlowPrompt = z.infer<typeof GoogleFlowPromptSchema>;

export const ArchivalCandidateSchema = z.object({
	url: z.string().url(),
	thumbnailUrl: z.union([z.string().url(), z.literal("")]),
	sourceRepo: z.string().trim().min(1),
	title: z.string(),
	mediaType: z.enum(["image", "video"]),
	attribution: z.string(),
});
export type ArchivalCandidate = z.infer<typeof ArchivalCandidateSchema>;

export const Step4BeatSchema = z
	.object({
		beatIndex: z.number().int().nonnegative(),
		sectionName: z.string().trim().min(1),
		narratorText: z.string().trim().min(1),
		sfxCue: z.string().trim().nullable(),
		mood: z.string().trim().min(1),
		visualSource: VisualSourceSchema,
		avatarLayout: AvatarLayoutSchema,
		lowerThirdText: z.string().trim().nullable(),
		archivalSearch: ArchivalSearchSchema.nullable(),
		kenBurnsMotion: KenBurnsMotionSchema.default("STATIC"),
		googleFlow: GoogleFlowPromptSchema.nullable(),
		overlayStartOffsetSec: z.number().min(0).optional(),
		overlayDurationSec: z.number().positive().nullable().optional(),
	})
	.superRefine((beat, ctx) => {
		if (beat.visualSource === "GOOGLE_FLOW_HERO") {
			if (!beat.googleFlow) {
				ctx.addIssue({
					code: "custom",
					path: ["googleFlow"],
					message:
						"googleFlow { imagePrompt, animationPrompt } is required when visualSource is GOOGLE_FLOW_HERO",
				});
			}
			if (beat.archivalSearch !== null) {
				ctx.addIssue({
					code: "custom",
					path: ["archivalSearch"],
					message:
						"archivalSearch must be null when visualSource is GOOGLE_FLOW_HERO",
				});
			}
		} else if (
			beat.visualSource === "ARCHIVAL_IMAGE" ||
			beat.visualSource === "ARCHIVAL_VIDEO"
		) {
			if (!beat.archivalSearch) {
				ctx.addIssue({
					code: "custom",
					path: ["archivalSearch"],
					message:
						"archivalSearch is required when visualSource is ARCHIVAL_IMAGE or ARCHIVAL_VIDEO",
				});
			}
			if (beat.googleFlow !== null) {
				ctx.addIssue({
					code: "custom",
					path: ["googleFlow"],
					message: "googleFlow must be null for ARCHIVAL_* beats",
				});
			}
		} else if (beat.visualSource === "AVATAR") {
			if (beat.archivalSearch !== null) {
				ctx.addIssue({
					code: "custom",
					path: ["archivalSearch"],
					message: "archivalSearch must be null when visualSource is AVATAR",
				});
			}
			if (beat.googleFlow !== null) {
				ctx.addIssue({
					code: "custom",
					path: ["googleFlow"],
					message: "googleFlow must be null when visualSource is AVATAR",
				});
			}
		}
	});
export type Step4Beat = z.infer<typeof Step4BeatSchema>;

export const Step4BeatsOutputSchema = z
	.array(Step4BeatSchema)
	.min(1, "Step 4 must generate at least one visual beat")
	.superRefine((beats, ctx) => {
		let googleFlowCount = 0;

		for (let i = 0; i < beats.length; i++) {
			const beat = beats[i];
			if (beat.beatIndex !== i) {
				ctx.addIssue({
					code: "custom",
					path: [i, "beatIndex"],
					message: `beatIndex must be 0-based sequential (expected ${i}, received ${beat.beatIndex})`,
				});
			}

			if (beat.visualSource === "GOOGLE_FLOW_HERO") {
				googleFlowCount += 1;
				if (i > 0 && beats[i - 1].visualSource === "GOOGLE_FLOW_HERO") {
					ctx.addIssue({
						code: "custom",
						path: [i, "visualSource"],
						message: `Back-to-back GOOGLE_FLOW_HERO beats are not allowed (beats ${i - 1} and ${i})`,
					});
				}
			}
		}

		if (googleFlowCount > 6) {
			ctx.addIssue({
				code: "custom",
				message: `At most 6 GOOGLE_FLOW_HERO beats are allowed across the episode (received ${googleFlowCount})`,
			});
		}
	});
export type Step4BeatsOutput = z.infer<typeof Step4BeatsOutputSchema>;

export const Step5ABPairSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1)
		.max(60, "A/B title must be under 60 characters"),
	thumbnailText: z.string().trim().min(1),
	thumbnailConcept: z.string().trim().optional(),
});
export type Step5ABPair = z.infer<typeof Step5ABPairSchema>;

export const Step5ChapterSchema = z.object({
	timestamp: z.string().trim().min(1),
	label: z.string().trim().min(1),
});
export type Step5Chapter = z.infer<typeof Step5ChapterSchema>;

export const Step5MetadataSchema = z.object({
	abPairs: z
		.array(Step5ABPairSchema)
		.length(3, "Exactly 3 A/B title + thumbnail pairs are required"),
	backupTitles: z
		.array(
			z
				.string()
				.trim()
				.min(1)
				.max(60, "Backup title must be under 60 characters"),
		)
		.length(2, "Exactly 2 backup titles are required"),
	description: z.string().trim().min(1),
	chapters: z.array(Step5ChapterSchema).min(1),
	tags: z
		.array(z.string().trim().min(1))
		.min(1)
		.refine((tags) => tags.join(",").length < 500, {
			message: "Comma-joined tags must be strictly under 500 characters",
		}),
	thumbnailPrompt: z.string().trim().min(1),
});
export type Step5Metadata = z.infer<typeof Step5MetadataSchema>;

export const GeneratePipelineRequestSchema = z.object({
	startStep: z.union([
		z.literal(1),
		z.literal(2),
		z.literal(3),
		z.literal(4),
		z.literal(5),
	]).optional(),
});
export type GeneratePipelineRequest = z.infer<
	typeof GeneratePipelineRequestSchema
>;
