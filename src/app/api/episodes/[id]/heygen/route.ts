import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { mirrorRemoteUrlToBlob } from "@/lib/services/blob";
import {
	createHeyGenVideo,
	getHeyGenVideoStatus,
} from "@/lib/services/heygen";
import { sanitizeScriptForHeyGen } from "@/lib/services/scriptSanitizer";
import { ObjectIdSchema } from "@/lib/validation/episode";
import { TriggerHeyGenRequestSchema } from "@/lib/validation/heygen";
import { Episode } from "@/models/Episode";

export const maxDuration = 300;

interface RouteContext {
	params: Promise<{ id: string }>;
}

/**
 * POST /api/episodes/[id]/heygen
 * Sanitizes Step 3 narration (if requested or empty) and triggers HeyGen API v3 video creation.
 */
export async function POST(req: Request, context: RouteContext) {
	try {
		const { id } = await context.params;
		const parsedId = ObjectIdSchema.safeParse(id);
		if (!parsedId.success) {
			return NextResponse.json(
				{ error: "Invalid episode ID" },
				{ status: 400 },
			);
		}

		let rawBody: unknown = {};
		const rawText = await req.text();
		if (rawText.trim().length > 0) {
			try {
				rawBody = JSON.parse(rawText);
			} catch {
				return NextResponse.json(
					{ error: "Invalid JSON request body" },
					{ status: 400 },
				);
			}
		}

		const parsedReq = TriggerHeyGenRequestSchema.safeParse(rawBody);
		if (!parsedReq.success) {
			return NextResponse.json(
				{ error: "Validation failed", details: parsedReq.error.issues },
				{ status: 400 },
			);
		}

		await connectToDatabase();
		const episode = await Episode.findById(parsedId.data);
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		const avatarId =
			parsedReq.data.avatarId ??
			episode.heygen.avatarId ??
			process.env.HEYGEN_DEFAULT_AVATAR_ID?.trim() ??
			"";
		const voiceId =
			parsedReq.data.voiceId ??
			episode.heygen.voiceId ??
			process.env.HEYGEN_DEFAULT_VOICE_ID?.trim() ??
			null;

		if (!avatarId) {
			return NextResponse.json(
				{
					error:
						"avatarId is required (provide in request or set HEYGEN_DEFAULT_AVATAR_ID in .env.local).",
				},
				{ status: 400 },
			);
		}

		let narrationText = episode.pipeline.cleanNarrationText.trim();
		if (parsedReq.data.cleanNarrationText) {
			narrationText = parsedReq.data.cleanNarrationText.trim();
			episode.pipeline.cleanNarrationText = narrationText;
		} else if (parsedReq.data.resanitize || !narrationText) {
			narrationText = sanitizeScriptForHeyGen(episode.pipeline.step3FullScript);
			episode.pipeline.cleanNarrationText = narrationText;
		}

		if (!narrationText) {
			return NextResponse.json(
				{
					error:
						"No narration text available. Generate Step 3 script or provide cleanNarrationText first.",
				},
				{ status: 400 },
			);
		}

		const { videoId, callbackUrl } = await createHeyGenVideo({
			narrationText,
			avatarId,
			voiceId: voiceId || undefined,
			episodeId: parsedId.data,
			episodeTitle: episode.title,
		});

		episode.heygen.videoId = videoId;
		episode.heygen.avatarId = avatarId;
		episode.heygen.voiceId = voiceId || null;
		episode.heygen.status = "PENDING";
		episode.heygen.videoUrl = null;
		episode.heygen.blobUrl = null;
		episode.heygen.durationSeconds = null;
		episode.heygen.error = null;
		episode.status = "AVATAR_PENDING";
		episode.lastError = null;

		await episode.save();

		return NextResponse.json(
			{
				episode,
				videoId,
				callbackUrl,
			},
			{ status: 202 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to trigger HeyGen generation";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

/**
 * GET /api/episodes/[id]/heygen
 * Manual "Sync Status" polling fallback (especially useful in local dev without webhook tunnels).
 * Mirrors the completed HeyGen MP4 into Vercel Blob if not yet mirrored.
 */
export async function GET(_req: Request, context: RouteContext) {
	try {
		const { id } = await context.params;
		const parsedId = ObjectIdSchema.safeParse(id);
		if (!parsedId.success) {
			return NextResponse.json(
				{ error: "Invalid episode ID" },
				{ status: 400 },
			);
		}

		await connectToDatabase();
		const episode = await Episode.findById(parsedId.data);
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		const videoId = episode.heygen.videoId;
		if (!videoId) {
			return NextResponse.json(
				{ error: "No HeyGen videoId recorded for this episode yet." },
				{ status: 400 },
			);
		}

		const heygenStatus = await getHeyGenVideoStatus(videoId);
		episode.heygen.status = heygenStatus.status;
		if (heygenStatus.videoUrl) {
			episode.heygen.videoUrl = heygenStatus.videoUrl;
		}
		if (heygenStatus.durationSeconds !== null) {
			episode.heygen.durationSeconds = heygenStatus.durationSeconds;
		}

		if (heygenStatus.status === "COMPLETED" && heygenStatus.videoUrl) {
			if (!episode.heygen.blobUrl) {
				const mirrored = await mirrorRemoteUrlToBlob({
					sourceUrl: heygenStatus.videoUrl,
					pathname: `episodes/${parsedId.data}/heygen-${videoId}.mp4`,
					contentTypeFallback: "video/mp4",
					multipart: true,
				});
				episode.heygen.blobUrl = mirrored.blobUrl;
			}
			episode.heygen.error = null;
			if (
				episode.status === "DRAFT" ||
				episode.status === "SCRIPTED" ||
				episode.status === "AVATAR_PENDING" ||
				episode.status === "FAILED"
			) {
				episode.status = "AVATAR_READY";
			}
			episode.lastError = null;
		} else if (heygenStatus.status === "FAILED") {
			const errorMsg = heygenStatus.error || "HeyGen video generation failed";
			episode.heygen.error = errorMsg;
			episode.status = "FAILED";
			episode.lastError = `HeyGen failed: ${errorMsg}`;
		}

		await episode.save();

		return NextResponse.json(
			{
				episode,
				heygenStatus,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to sync HeyGen video status";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
