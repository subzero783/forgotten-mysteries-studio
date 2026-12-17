import { after, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { mirrorRemoteUrlToBlob } from "@/lib/services/blob";
import {
	getHeyGenVideoStatus,
	verifyHeyGenSignature,
} from "@/lib/services/heygen";
import { ObjectIdSchema } from "@/lib/validation/episode";
import {
	HeyGenWebhookPayloadSchema,
	type HeyGenWebhookPayload,
} from "@/lib/validation/heygen";
import { Episode } from "@/models/Episode";
import { WebhookEvent } from "@/models/WebhookEvent";

export const maxDuration = 300;

function isMongoDuplicateKeyError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === 11000
	);
}

async function processHeyGenWebhookEvent(
	payload: HeyGenWebhookPayload,
): Promise<void> {
	await connectToDatabase();

	const { event_type, event_data } = payload;
	const videoId = event_data.video_id;

	let episode = await Episode.findOne({ "heygen.videoId": videoId });
	if (!episode && event_data.callback_id) {
		const parsedCallbackId = ObjectIdSchema.safeParse(event_data.callback_id);
		if (parsedCallbackId.success) {
			episode = await Episode.findById(parsedCallbackId.data);
		}
	}

	if (!episode) {
		console.warn(
			`[HeyGen Webhook] No Episode matched video_id=${videoId} (callback_id=${event_data.callback_id ?? "none"})`,
		);
		return;
	}

	const episodeId = String(episode._id);

	if (event_type === "avatar_video.success") {
		try {
			const sourceUrl = event_data.url;
			if (!sourceUrl) {
				throw new Error("Webhook avatar_video.success missing event_data.url");
			}

			episode.heygen.videoId = videoId;
			episode.heygen.videoUrl = sourceUrl;

			// Best-effort lookup to capture exact durationSeconds from HeyGen status API
			if (episode.heygen.durationSeconds === null) {
				try {
					const statusInfo = await getHeyGenVideoStatus(videoId);
					if (statusInfo.durationSeconds !== null) {
						episode.heygen.durationSeconds = statusInfo.durationSeconds;
					}
				} catch (statusErr) {
					console.warn(
						`[HeyGen Webhook] Non-fatal status lookup error for ${videoId}:`,
						statusErr,
					);
				}
			}

			const mirrored = await mirrorRemoteUrlToBlob({
				sourceUrl,
				pathname: `episodes/${episodeId}/heygen-${videoId}.mp4`,
				contentTypeFallback: "video/mp4",
				multipart: true,
			});

			episode.heygen.blobUrl = mirrored.blobUrl;
			episode.heygen.status = "COMPLETED";
			episode.heygen.error = null;
			episode.status = "AVATAR_READY";
			episode.lastError = null;
			await episode.save();
		} catch (err) {
			const msg =
				err instanceof Error
					? err.message
					: "Failed to mirror HeyGen MP4 to Vercel Blob";
			console.error(
				`[HeyGen Webhook] Error mirroring video ${videoId} for episode ${episodeId}:`,
				err,
			);
			episode.heygen.status = "FAILED";
			episode.heygen.error = msg;
			episode.status = "FAILED";
			episode.lastError = `HeyGen webhook processing failed: ${msg}`;
			await episode.save().catch(() => {});
		}
		return;
	}

	if (event_type === "avatar_video.fail") {
		const errorMsg = event_data.msg || "HeyGen avatar video generation failed";
		episode.heygen.videoId = videoId;
		episode.heygen.status = "FAILED";
		episode.heygen.error = errorMsg;
		episode.status = "FAILED";
		episode.lastError = `HeyGen failed: ${errorMsg}`;
		await episode.save();
	}
}

export async function POST(req: Request) {
	const secret = process.env.HEYGEN_WEBHOOK_SECRET?.trim();
	if (!secret) {
		return NextResponse.json(
			{ error: "HEYGEN_WEBHOOK_SECRET is not configured" },
			{ status: 500 },
		);
	}

	// 1. Read exact raw bytes before any JSON parsing for HMAC-SHA256 verification
	const rawBody = Buffer.from(await req.arrayBuffer());
	const signatureHeader = req.headers.get("signature");

	if (!verifyHeyGenSignature(rawBody, signatureHeader, secret)) {
		return NextResponse.json(
			{ error: "Invalid webhook signature" },
			{ status: 401 },
		);
	}

	// 2. Parse & validate JSON payload with Zod
	let rawJson: unknown;
	try {
		rawJson = JSON.parse(rawBody.toString("utf8"));
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON webhook payload" },
			{ status: 400 },
		);
	}

	const parsed = HeyGenWebhookPayloadSchema.safeParse(rawJson);
	if (!parsed.success) {
		return NextResponse.json(
			{ error: "Webhook payload validation failed", details: parsed.error.issues },
			{ status: 400 },
		);
	}

	// 3. Atomic idempotency check via x-heygen-event-id
	const eventId = req.headers.get("x-heygen-event-id")?.trim();
	if (eventId) {
		await connectToDatabase();
		try {
			await WebhookEvent.create({
				eventId,
				source: "heygen",
				eventType: parsed.data.event_type,
			});
		} catch (error) {
			if (isMongoDuplicateKeyError(error)) {
				return NextResponse.json(
					{ received: true, duplicate: true },
					{ status: 200 },
				);
			}
			const message =
				error instanceof Error
					? error.message
					: "Failed to record webhook event";
			return NextResponse.json({ error: message }, { status: 500 });
		}
	}

	// 4. Return fast 200 OK while mirroring MP4 to Vercel Blob in background via after()
	after(async () => {
		try {
			await processHeyGenWebhookEvent(parsed.data);
		} catch (error) {
			console.error("[HeyGen Webhook] Unhandled background error:", error);
		}
	});

	return NextResponse.json({ received: true }, { status: 200 });
}
