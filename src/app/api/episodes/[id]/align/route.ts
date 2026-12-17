import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
	alignBeatsToTranscript,
	syncChaptersFromBeats,
} from "@/lib/services/alignment";
import { transcribeMediaUrl } from "@/lib/services/transcribe";
import { ObjectIdSchema } from "@/lib/validation/episode";
import { Episode } from "@/models/Episode";

export const maxDuration = 300;

const AlignRequestSchema = z.object({
	realignOnly: z.boolean().optional().default(false),
});

interface RouteContext {
	params: Promise<{ id: string }>;
}

/**
 * POST /api/episodes/[id]/align
 * Transcribes heygen.blobUrl via Deepgram Nova-3 (or reuses stored words if realignOnly=true),
 * aligns all Step 4 beats to exact 30fps startFrame/endFrame with zero gaps/overlaps,
 * and syncs Step 5 YouTube chapter timestamps + description.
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

		const parsedReq = AlignRequestSchema.safeParse(rawBody);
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

		if (episode.beats.length === 0) {
			return NextResponse.json(
				{
					error:
						"Episode has no Step 4 beats to align. Run the script pipeline first.",
				},
				{ status: 400 },
			);
		}

		let words = episode.transcript.words;
		let durationSeconds = episode.heygen.durationSeconds ?? 0;

		if (parsedReq.data.realignOnly) {
			if (words.length === 0) {
				return NextResponse.json(
					{
						error:
							"Cannot run realignOnly: no stored transcript words found. Run full transcription first.",
					},
					{ status: 400 },
				);
			}
			if (durationSeconds <= 0) {
				durationSeconds = words[words.length - 1].endMs / 1000;
			}
		} else {
			const blobUrl = episode.heygen.blobUrl;
			if (!blobUrl) {
				return NextResponse.json(
					{
						error:
							"HeyGen video is not mirrored to Vercel Blob yet. Wait for the webhook or click Sync Status first.",
					},
					{ status: 400 },
				);
			}

			const transcription = await transcribeMediaUrl(blobUrl);
			episode.transcript = {
				provider: transcription.provider,
				fullText: transcription.fullText,
				words: transcription.words,
			};
			episode.heygen.durationSeconds = transcription.durationSeconds;

			words = transcription.words;
			durationSeconds = transcription.durationSeconds;
		}

		const plainBeats = episode.beats.map((b) => ({
			beatIndex: b.beatIndex,
			sectionName: b.sectionName,
			narratorText: b.narratorText,
			startFrame: b.startFrame,
			endFrame: b.endFrame,
		}));

		const aligned = alignBeatsToTranscript(plainBeats, words, durationSeconds, 30);

		for (let i = 0; i < episode.beats.length; i++) {
			episode.beats[i].startFrame = aligned.beats[i].startFrame;
			episode.beats[i].endFrame = aligned.beats[i].endFrame;
		}

		let chaptersSynced = false;
		if (episode.pipeline.step5Metadata) {
			const updatedMetadata = syncChaptersFromBeats(
				aligned.beats,
				{
					abPairs: episode.pipeline.step5Metadata.abPairs,
					backupTitles: episode.pipeline.step5Metadata.backupTitles,
					description: episode.pipeline.step5Metadata.description,
					chapters: episode.pipeline.step5Metadata.chapters,
					tags: episode.pipeline.step5Metadata.tags,
					thumbnailPrompt: episode.pipeline.step5Metadata.thumbnailPrompt,
				},
				30,
			);
			if (updatedMetadata) {
				episode.pipeline.step5Metadata = updatedMetadata;
				chaptersSynced = true;
			}
		}

		episode.status = "ASSETS_REVIEW";
		episode.lastError = null;
		await episode.save();

		return NextResponse.json(
			{
				episode,
				alignment: {
					totalFrames: aligned.totalFrames,
					durationSeconds,
					wordCount: words.length,
					matchedWordRatio: Number(aligned.matchedWordRatio.toFixed(4)),
					chaptersSynced,
				},
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to align episode beats";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
