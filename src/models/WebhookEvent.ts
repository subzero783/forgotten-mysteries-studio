import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IWebhookEvent {
	eventId: string;
	source: "heygen";
	eventType: string;
	receivedAt: Date;
}

export interface IWebhookEventDocument extends IWebhookEvent, Document {}

const WebhookEventSchema = new Schema<IWebhookEventDocument>({
	eventId: { type: String, required: true, unique: true },
	source: { type: String, enum: ["heygen"], required: true, default: "heygen" },
	eventType: { type: String, required: true },
	receivedAt: {
		type: Date,
		default: Date.now,
		expires: 60 * 60 * 24 * 30, // 30-day TTL
	},
});

export const WebhookEvent: Model<IWebhookEventDocument> =
	(mongoose.models.WebhookEvent as Model<IWebhookEventDocument> | undefined) ??
	mongoose.model<IWebhookEventDocument>("WebhookEvent", WebhookEventSchema);
