import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongodb";
import { searchArchivalMedia } from "@/lib/services/archival";
import { ObjectIdSchema } from "@/lib/validation/episode";
import { PreferredRepoSchema } from "@/lib/validation/pipeline";
import { Episode, type IEpisodeBeat } from "@/models/Episode";

export const maxDuration = 300;

const ArchivalRepoKeySchema = z.enum([
	"WIKIMEDIA",
	"LOC",
	"INTERNET_ARCHIVE",
	"PIXABAY",
]);

const FetchArchivalRequestSchema = z.object({
	beatIndex: z.number().int().nonnegative().optional(),
	customQuery: z.string().trim().min(1).max(200).optional(),
	preferredRepo: PreferredRepoSchema.optional(),
	repos: z.array(ArchivalRepoKeySchema).min(1).optional(),
	mediaType: z.enum(["image", "video"]).optional(),
	limit: z.number().int().min(1).max(16).optional().default(8),
});

interface RouteContext {
	params: Promise<{ id: string }>;
}

const CONCURRENCY = 4;

/**
 * POST /api/episodes/[id]/fetch-archival
 * Fetches normalized archival candidates across Internet Archive, Library of Congress,
 * Wikimedia Commons, and Pixabay for all ARCHIVAL_* beats (or a single beat with optional customQuery).
 * Auto-selects candidate #1 ONLY when beat.selectedAssetUrl is currently null.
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

		const parsedReq = FetchArchivalRequestSchema.safeParse(rawBody);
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

		const {
			beatIndex,
			customQuery,
			preferredRepo,
			repos,
			mediaType: requestedMediaType,
			limit,
		} = parsedReq.data;

		let targetBeats: IEpisodeBeat[];
		if (beatIndex !== undefined) {
			const match = episode.beats.find((b) => b.beatIndex === beatIndex);
			if (!match) {
				return NextResponse.json(
					{ error: `Beat at beatIndex ${beatIndex} not found` },
					{ status: 404 },
				);
			}
			targetBeats = [match];
		} else {
			targetBeats = episode.beats.filter(
				(b) =>
					b.visualSource === "ARCHIVAL_IMAGE" ||
					b.visualSource === "ARCHIVAL_VIDEO",
			);
		}

		if (targetBeats.length === 0) {
			return NextResponse.json(
				{
					episode,
					fetchedCount: 0,
					totalCandidates: 0,
					beatResults: [],
				},
				{ status: 200 },
			);
		}

		const beatResults: Array<{
			beatIndex: number;
			candidateCount: number;
			usedFallback: boolean;
			autoSelected: boolean;
			errors: Array<{ repo: string; message: string }>;
		}> = [];

		// Process beats in bounded parallel batches to respect archival API rate limits
		for (let i = 0; i < targetBeats.length; i += CONCURRENCY) {
			const batch = targetBeats.slice(i, i + CONCURRENCY);
			const outcomes = await Promise.all(
				batch.map(async (beat) => {
					const mediaType =
						requestedMediaType ??
						(beat.visualSource === "ARCHIVAL_VIDEO" ? "video" : "image");
					const primaryQuery =
						customQuery ??
						beat.archivalSearch?.primaryQuery ??
						beat.sectionName;
					const fallbackQuery = customQuery
						? undefined
						: beat.archivalSearch?.fallbackQuery;
					const repo =
						preferredRepo ?? beat.archivalSearch?.preferredRepo ?? "ANY";

					const result = await searchArchivalMedia({
						primaryQuery,
						fallbackQuery,
						preferredRepo: repo,
						repos,
						mediaType,
						limit,
					});

					beat.candidates = result.candidates;

					let autoSelected = false;
					if (
						beat.selectedAssetUrl === null &&
						result.candidates.length > 0 &&
						(beat.visualSource === "ARCHIVAL_IMAGE" ||
							beat.visualSource === "ARCHIVAL_VIDEO")
					) {
						beat.selectedAssetUrl = result.candidates[0].url;
						autoSelected = true;
					}

					return {
						beatIndex: beat.beatIndex,
						candidateCount: result.candidates.length,
						usedFallback: result.usedFallback,
						autoSelected,
						errors: result.errors,
					};
				}),
			);

			beatResults.push(...outcomes);
		}

		await episode.save();

		const totalCandidates = beatResults.reduce(
			(sum, item) => sum + item.candidateCount,
			0,
		);

		return NextResponse.json(
			{
				episode,
				fetchedCount: beatResults.length,
				totalCandidates,
				beatResults,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to fetch archival media";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
