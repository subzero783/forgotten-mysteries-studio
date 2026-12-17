import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { z } from "zod";

const ALLOWED_CONTENT_TYPES = [
	"video/mp4",
	"video/webm",
	"image/jpeg",
	"image/png",
	"image/webp",
	"audio/mpeg",
	"audio/wav",
];

// 250 MB ceiling for 1080p Google Flow hero clips & archival videos
const MAXIMUM_UPLOAD_SIZE_BYTES = 250 * 1024 * 1024;

const ClientUploadPayloadSchema = z.object({
	episodeId: z.string().optional(),
	beatIndex: z.number().int().nonnegative().optional(),
	kind: z.enum(["google-flow-hero", "custom-archival", "audio"]).optional(),
});

/**
 * POST /api/upload
 * Vercel Blob direct client upload token-exchange handler (@vercel/blob/client).
 * Bypasses Vercel Serverless Function's 4.5 MB request body limit so large
 * Google Flow hero .mp4 clips and archival assets upload directly to Vercel Blob.
 */
export async function POST(request: Request) {
	const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
	if (!token) {
		return NextResponse.json(
			{
				error:
					"BLOB_READ_WRITE_TOKEN is not configured. Add it to .env.local (see .env.example).",
			},
			{ status: 500 },
		);
	}

	let body: HandleUploadBody;
	try {
		body = (await request.json()) as HandleUploadBody;
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON upload payload" },
			{ status: 400 },
		);
	}

	try {
		const jsonResponse = await handleUpload({
			token,
			body,
			request,
			onBeforeGenerateToken: async (_pathname, clientPayload) => {
				let validatedPayload: string | null = null;
				if (clientPayload) {
					try {
						const parsed = ClientUploadPayloadSchema.safeParse(
							JSON.parse(clientPayload),
						);
						if (!parsed.success) {
							throw new Error("Invalid clientPayload metadata");
						}
						validatedPayload = JSON.stringify(parsed.data);
					} catch (err) {
						throw new Error(
							err instanceof Error
								? err.message
								: "Malformed clientPayload JSON",
						);
					}
				}

				return {
					allowedContentTypes: ALLOWED_CONTENT_TYPES,
					maximumSizeInBytes: MAXIMUM_UPLOAD_SIZE_BYTES,
					addRandomSuffix: true,
					tokenPayload: validatedPayload,
				};
			},
			onUploadCompleted: async ({ blob }) => {
				console.info(
					`[Blob Upload Completed] pathname=${blob.pathname} url=${blob.url}`,
				);
			},
		});

		return NextResponse.json(jsonResponse);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Upload token generation failed";
		return NextResponse.json({ error: message }, { status: 400 });
	}
}
