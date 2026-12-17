import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongodb";
import { mirrorRemoteUrlToBlob } from "@/lib/services/blob";
import { ObjectIdSchema } from "@/lib/validation/episode";
import { Episode } from "@/models/Episode";

export const maxDuration = 300;

const MirrorAssetRequestSchema = z.object({
	beatIndex: z.number().int().nonnegative(),
	sourceUrl: z
		.string()
		.trim()
		.url("sourceUrl must be a valid URL")
		.refine((value) => {
			try {
				return new URL(value).protocol === "https:";
			} catch {
				return false;
			}
		}, "Only https:// URLs are allowed for archival mirroring"),
});

interface RouteContext {
	params: Promise<{ id: string }>;
}

function inferExtension(
	sourceUrl: string,
	visualSource: string,
): { ext: string; contentTypeFallback: string } {
	try {
		const pathname = new URL(sourceUrl).pathname.toLowerCase();
		if (pathname.endsWith(".mp4")) {
			return { ext: "mp4", contentTypeFallback: "video/mp4" };
		}
		if (pathname.endsWith(".webm")) {
			return { ext: "webm", contentTypeFallback: "video/webm" };
		}
		if (pathname.endsWith(".png")) {
			return { ext: "png", contentTypeFallback: "image/png" };
		}
		if (pathname.endsWith(".webp")) {
			return { ext: "webp", contentTypeFallback: "image/webp" };
		}
		if (pathname.endsWith(".jpg") || pathname.endsWith(".jpeg")) {
			return { ext: "jpg", contentTypeFallback: "image/jpeg" };
		}
	} catch {
		// Fall back to visualSource below
	}

	if (visualSource === "ARCHIVAL_VIDEO" || visualSource === "GOOGLE_FLOW_HERO") {
		return { ext: "mp4", contentTypeFallback: "video/mp4" };
	}
	return { ext: "jpg", contentTypeFallback: "image/jpeg" };
}

/**
 * POST /api/episodes/[id]/mirror-asset
 * Mirrors an approved external archival URL (https:// only) into Vercel Blob
 * and saves the permanent URL to beat.cachedBlobUrl (protecting Remotion renders
 * from Pixabay 24-hour URL expiry and third-party archival rate limits).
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

		let rawBody: unknown;
		try {
			rawBody = await req.json();
		} catch {
			return NextResponse.json(
				{ error: "Invalid JSON request body" },
				{ status: 400 },
			);
		}

		const parsedReq = MirrorAssetRequestSchema.safeParse(rawBody);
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

		const { beatIndex, sourceUrl } = parsedReq.data;
		const targetBeat = episode.beats.find((b) => b.beatIndex === beatIndex);
		if (!targetBeat) {
			return NextResponse.json(
				{ error: `Beat at beatIndex ${beatIndex} not found` },
				{ status: 404 },
			);
		}

		const urlHash = crypto
			.createHash("sha256")
			.update(sourceUrl)
			.digest("hex")
			.slice(0, 10);
		const { ext, contentTypeFallback } = inferExtension(
			sourceUrl,
			targetBeat.visualSource,
		);
		const pathname = `episodes/${parsedId.data}/archival-beat-${beatIndex}-${urlHash}.${ext}`;

		const mirrored = await mirrorRemoteUrlToBlob({
			sourceUrl,
			pathname,
			contentTypeFallback,
			multipart: true,
		});

		targetBeat.cachedBlobUrl = mirrored.blobUrl;
		if (!targetBeat.selectedAssetUrl) {
			targetBeat.selectedAssetUrl = sourceUrl;
		}

		await episode.save();

		return NextResponse.json(
			{
				episode,
				beatIndex,
				cachedBlobUrl: mirrored.blobUrl,
				contentType: mirrored.contentType,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to mirror archival asset to Vercel Blob";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
