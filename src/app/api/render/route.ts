import crypto from "node:crypto";
import {
	addBundleToSandbox,
	createSandbox,
	renderMediaOnVercel,
} from "@remotion/vercel";
import type { Sandbox } from "@vercel/sandbox";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { mirrorRemoteUrlToBlob } from "@/lib/services/blob";
import {
	buildDocumentaryPropsFromEpisode,
	DOCUMENTARY_COMPOSITION_ID,
	StartRenderRequestSchema,
	validateEpisodeRenderReadiness,
} from "@/lib/validation/render";
import { Episode } from "@/models/Episode";
import { bundleRemotionProject } from "./helpers";
import { restoreSnapshot } from "./restore-snapshot";

export const maxDuration = 300;

function inferArchivalExtension(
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
		// Fall back to visualSource
	}

	if (visualSource === "ARCHIVAL_VIDEO" || visualSource === "GOOGLE_FLOW_HERO") {
		return { ext: "mp4", contentTypeFallback: "video/mp4" };
	}
	return { ext: "jpg", contentTypeFallback: "image/jpeg" };
}

/**
 * POST /api/render
 * Validates episode render readiness, mirrors any uncached selected archival assets
 * to Vercel Blob, and kicks off a detached @remotion/vercel Sandbox render of
 * ForgottenMysteriesDoc outputting directly to Vercel Blob.
 */
export async function POST(req: Request) {
	const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
	if (!blobToken) {
		return NextResponse.json(
			{
				error:
					"BLOB_READ_WRITE_TOKEN is not set. Add it to .env.local (see .env.example).",
			},
			{ status: 500 },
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

	const parsed = StartRenderRequestSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{ error: "Validation failed", details: parsed.error.issues },
			{ status: 400 },
		);
	}

	const { episodeId } = parsed.data;
	await connectToDatabase();

	const episode = await Episode.findById(episodeId);
	if (!episode) {
		return NextResponse.json({ error: "Episode not found" }, { status: 404 });
	}

	const readiness = validateEpisodeRenderReadiness(episode);
	if (!readiness.ready) {
		return NextResponse.json(
			{
				error: "Episode is not ready for rendering",
				issues: readiness.issues,
			},
			{ status: 400 },
		);
	}

	// Pre-flight archival mirroring: cache any uncached selected archival URLs into Vercel Blob
	let mirroredArchivalCount = 0;
	if (readiness.uncachedArchivalBeatIndices.length > 0) {
		try {
			for (const beatIndex of readiness.uncachedArchivalBeatIndices) {
				const beat = episode.beats.find((b) => b.beatIndex === beatIndex);
				if (!beat || !beat.selectedAssetUrl || beat.cachedBlobUrl) continue;

				const urlHash = crypto
					.createHash("sha256")
					.update(beat.selectedAssetUrl)
					.digest("hex")
					.slice(0, 10);
				const { ext, contentTypeFallback } = inferArchivalExtension(
					beat.selectedAssetUrl,
					beat.visualSource,
				);

				const mirrored = await mirrorRemoteUrlToBlob({
					sourceUrl: beat.selectedAssetUrl,
					pathname: `episodes/${episodeId}/archival-beat-${beatIndex}-${urlHash}.${ext}`,
					contentTypeFallback,
					multipart: true,
				});

				beat.cachedBlobUrl = mirrored.blobUrl;
				mirroredArchivalCount += 1;
			}
			await episode.save();
		} catch (mirrorErr) {
			const msg =
				mirrorErr instanceof Error
					? mirrorErr.message
					: "Pre-flight archival Blob mirroring failed";
			return NextResponse.json(
				{ error: `Pre-flight archival mirroring failed: ${msg}` },
				{ status: 500 },
			);
		}
	}

	const inputProps = buildDocumentaryPropsFromEpisode(episode);
	let sandbox: Sandbox | null = null;

	try {
		sandbox = process.env.VERCEL
			? await restoreSnapshot()
			: await createSandbox();

		if (!process.env.VERCEL) {
			bundleRemotionProject(".remotion");
			await addBundleToSandbox({ sandbox, bundleDir: ".remotion" });
		}

		const blobPath = `episodes/${episodeId}/final-${Date.now()}.mp4`;

		const { sandboxId, cmdId } = await renderMediaOnVercel({
			sandbox,
			compositionId: DOCUMENTARY_COMPOSITION_ID,
			inputProps,
			detached: true,
			codec: "h264",
			audioCodec: "aac",
			vercelBlob: {
				blobToken,
				access: "public",
				blobPath,
			},
		});

		episode.render = {
			sandboxId,
			cmdId,
			progress: 0,
			stage: "STARTING",
			outputBlobUrl: episode.render.outputBlobUrl,
			error: null,
			startedAt: new Date(),
			completedAt: null,
		};
		episode.status = "RENDERING";
		episode.lastError = null;
		await episode.save();

		return NextResponse.json(
			{
				episode,
				sandboxId,
				cmdId,
				mirroredArchivalCount,
			},
			{ status: 202 },
		);
	} catch (error) {
		if (sandbox) {
			await sandbox.stop().catch(() => {});
		}
		const message =
			error instanceof Error ? error.message : "Failed to start Vercel render";
		episode.render.stage = "ERROR";
		episode.render.error = message;
		episode.status = "FAILED";
		episode.lastError = `Render start failed: ${message}`;
		await episode.save().catch(() => {});

		return NextResponse.json({ error: message }, { status: 500 });
	}
}
