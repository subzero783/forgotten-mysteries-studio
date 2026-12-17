import { z } from "zod";
import { ObjectIdSchema } from "./episode";
import {
	AvatarLayoutSchema,
	KenBurnsMotionSchema,
	VisualSourceSchema,
} from "./pipeline";

export const DocumentaryBeatPropSchema = z.object({
	beatIndex: z.number().int().nonnegative(),
	sectionName: z.string(),
	narratorText: z.string(),
	sfxCue: z.string().nullable(),
	mood: z.string(),
	visualSource: VisualSourceSchema,
	avatarLayout: AvatarLayoutSchema,
	lowerThirdText: z.string().nullable(),
	kenBurnsMotion: KenBurnsMotionSchema,
	assetUrl: z.string().url().nullable(),
	startFrame: z.number().int().nonnegative(),
	endFrame: z.number().int().positive(),
});
export type DocumentaryBeatProp = z.infer<typeof DocumentaryBeatPropSchema>;

export const DocumentaryCompositionPropsSchema = z.object({
	episodeId: z.string(),
	title: z.string(),
	fps: z.literal(30),
	durationInFrames: z.number().int().positive(),
	heygenVideoUrl: z.string().url(),
	ambientAudioUrl: z.string().url().nullable().optional(),
	beats: z.array(DocumentaryBeatPropSchema).min(1),
});
export type DocumentaryCompositionProps = z.infer<
	typeof DocumentaryCompositionPropsSchema
>;

export const StartRenderRequestSchema = z.object({
	episodeId: ObjectIdSchema,
});
export type StartRenderRequest = z.infer<typeof StartRenderRequestSchema>;

export const RenderProgressQuerySchema = z.object({
	episodeId: ObjectIdSchema,
});
export type RenderProgressQuery = z.infer<typeof RenderProgressQuerySchema>;
