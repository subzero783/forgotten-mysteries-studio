import { GoogleGenAI } from "@google/genai";
import { put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongodb";
import { withRetry } from "@/lib/services/llm";
import { ObjectIdSchema } from "@/lib/validation/episode";
import { Episode } from "@/models/Episode";

export const maxDuration = 300;

const DEFAULT_IMAGE_MODEL = "gemini-nano-banana-3";

const GenerateImageRequestSchema = z.object({
	beatIndex: z.number().int().nonnegative(),
	prompt: z
		.string()
		.trim()
		.min(3, "Prompt must be at least 3 characters")
		.max(2000),
	aspectRatio: z.literal("16:9").optional().default("16:9"),
	imageSize: z.enum(["1K", "2K"]).optional().default("1K"),
});

interface RouteContext {
	params: Promise<{ id: string }>;
}

function buildDocumentaryImagePrompt(userPrompt: string): string {
	return [
		"Cinematic 16:9 35mm archival documentary still photograph.",
		"Dark, moody, authentic historical documentary atmosphere with subtle film grain and dramatic natural lighting.",
		"Strictly NO readable text, NO words, NO letters, NO captions, NO logos, and NO watermarks anywhere in the image.",
		"Advertiser-safe, non-graphic, grounded historical realism.",
		`Scene subject: ${userPrompt}`,
	].join(" ");
}

/**
 * POST /api/episodes/[id]/generate-image
 * Generates a 16:9 documentary still using Nano Banana 3 (GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3'),
 * uploads the decoded image directly to Vercel Blob, and saves it on the beat as AI_IMAGE.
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

		const apiKey = process.env.GEMINI_API_KEY?.trim();
		if (!apiKey) {
			return NextResponse.json(
				{ error: "GEMINI_API_KEY is not configured in .env.local" },
				{ status: 500 },
			);
		}

		const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
		if (!blobToken) {
			return NextResponse.json(
				{ error: "BLOB_READ_WRITE_TOKEN is not configured in .env.local" },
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

		const parsedReq = GenerateImageRequestSchema.safeParse(rawBody);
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

		const { beatIndex, prompt, aspectRatio, imageSize } = parsedReq.data;
		const targetBeat = episode.beats.find((b) => b.beatIndex === beatIndex);
		if (!targetBeat) {
			return NextResponse.json(
				{ error: `Beat at beatIndex ${beatIndex} not found` },
				{ status: 404 },
			);
		}

		const imageModel =
			process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
		const ai = new GoogleGenAI({ apiKey });
		const styledPrompt = buildDocumentaryImagePrompt(prompt);

		const response = await withRetry(
			(model) =>
				ai.models.generateContent({
					model,
					contents: styledPrompt,
					config: {
						responseModalities: ["IMAGE"],
						imageConfig: {
							aspectRatio,
							imageSize,
						},
					},
				}),
			{
				primaryModel: imageModel,
				fallbackModel: null,
			},
		);

		const parts = response.candidates?.[0]?.content?.parts ?? [];
		const imagePart = parts.find(
			(part) =>
				typeof part.inlineData?.data === "string" &&
				part.inlineData.data.length > 0,
		);

		if (!imagePart?.inlineData?.data) {
			return NextResponse.json(
				{
					error: `Model "${imageModel}" returned no inline image data. Try refining the prompt.`,
				},
				{ status: 502 },
			);
		}

		const mimeType = imagePart.inlineData.mimeType || "image/png";
		const ext =
			mimeType === "image/jpeg"
				? "jpg"
				: mimeType === "image/webp"
					? "webp"
					: "png";
		const imageBuffer = Buffer.from(imagePart.inlineData.data, "base64");

		const pathname = `episodes/${parsedId.data}/nb3-beat-${beatIndex}-${Date.now()}.${ext}`;
		const uploaded = await put(pathname, imageBuffer, {
			access: "public",
			addRandomSuffix: false,
			allowOverwrite: true,
			contentType: mimeType,
			token: blobToken,
		});

		targetBeat.visualSource = "AI_IMAGE";
		if (targetBeat.avatarLayout === "FULLSCREEN") {
			targetBeat.avatarLayout = "NONE";
		}
		targetBeat.selectedAssetUrl = uploaded.url;
		targetBeat.cachedBlobUrl = uploaded.url;
		targetBeat.uploadedMediaType = "image";
		targetBeat.googleFlow = {
			imagePrompt: prompt,
			animationPrompt:
				targetBeat.googleFlow?.animationPrompt ??
				"Subtle documentary ambient motion and slow atmospheric drift",
		};

		await episode.save();

		return NextResponse.json(
			{
				episode,
				beatIndex,
				imageUrl: uploaded.url,
				model: imageModel,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to generate image with Nano Banana 3";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
