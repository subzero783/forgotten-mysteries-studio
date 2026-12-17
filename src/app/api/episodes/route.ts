import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { CreateEpisodeSchema } from "@/lib/validation/episode";
import { Episode } from "@/models/Episode";

export async function GET() {
	try {
		await connectToDatabase();

		const episodes = await Episode.find(
			{},
			{
				title: 1,
				topic: 1,
				relatedVideoTopic: 1,
				status: 1,
				lastError: 1,
				"heygen.status": 1,
				"heygen.durationSeconds": 1,
				"render.stage": 1,
				"render.progress": 1,
				"render.outputBlobUrl": 1,
				beats: 1,
				createdAt: 1,
				updatedAt: 1,
			},
		)
			.sort({ updatedAt: -1 })
			.lean();

		const summary = episodes.map((ep) => ({
			_id: String(ep._id),
			title: ep.title,
			topic: ep.topic,
			relatedVideoTopic: ep.relatedVideoTopic,
			status: ep.status,
			lastError: ep.lastError ?? null,
			heygen: ep.heygen,
			render: ep.render,
			beatCount: Array.isArray(ep.beats) ? ep.beats.length : 0,
			createdAt: ep.createdAt,
			updatedAt: ep.updatedAt,
		}));

		return NextResponse.json({ episodes: summary }, { status: 200 });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to fetch episodes";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

export async function POST(req: Request) {
	try {
		let rawBody: unknown;
		try {
			rawBody = await req.json();
		} catch {
			return NextResponse.json(
				{ error: "Invalid JSON request body" },
				{ status: 400 },
			);
		}

		const parsed = CreateEpisodeSchema.safeParse(rawBody);
		if (!parsed.success) {
			return NextResponse.json(
				{
					error: "Validation failed",
					details: parsed.error.issues,
				},
				{ status: 400 },
			);
		}

		await connectToDatabase();

		const episode = await Episode.create({
			title: parsed.data.title,
			topic: parsed.data.topic,
			relatedVideoTopic: parsed.data.relatedVideoTopic,
			sourceText: parsed.data.sourceText,
			status: "DRAFT",
		});

		return NextResponse.json({ episode }, { status: 201 });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to create episode";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
