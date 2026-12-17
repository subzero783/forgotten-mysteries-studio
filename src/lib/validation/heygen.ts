import { z } from "zod";

export const TriggerHeyGenRequestSchema = z.object({
	avatarId: z.string().trim().min(1).optional(),
	voiceId: z.string().trim().min(1).optional(),
	cleanNarrationText: z.string().trim().min(1).optional(),
	resanitize: z.boolean().optional().default(false),
});
export type TriggerHeyGenRequest = z.infer<typeof TriggerHeyGenRequestSchema>;

export const HeyGenWebhookEventDataSchema = z.object({
	video_id: z.string().min(1),
	url: z.string().url().optional(),
	callback_id: z.string().optional(),
	msg: z.string().optional(),
	gif_download_url: z.string().url().optional(),
	video_share_page_url: z.string().url().optional(),
});

export const HeyGenWebhookPayloadSchema = z.object({
	event_type: z.string().min(1),
	event_data: HeyGenWebhookEventDataSchema,
});
export type HeyGenWebhookPayload = z.infer<typeof HeyGenWebhookPayloadSchema>;
