import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { ObjectIdSchema, UpdateEpisodeSchema } from "@/lib/validation/episode";
import { Episode } from "@/models/Episode";

interface RouteContext {
	params: Promise<{ id: string }>;
}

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
		const episode = await Episode.findById(parsedId.data).lean();
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json({ episode }, { status: 200 });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to load episode";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

export async function PATCH(req: Request, context: RouteContext) {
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

		const parsed = UpdateEpisodeSchema.safeParse(rawBody);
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
		const episode = await Episode.findById(parsedId.data);
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		const data = parsed.data;
		if (data.title !== undefined) episode.title = data.title;
		if (data.topic !== undefined) episode.topic = data.topic;
		if (data.relatedVideoTopic !== undefined) {
			episode.relatedVideoTopic = data.relatedVideoTopic;
		}
		if (data.sourceText !== undefined) episode.sourceText = data.sourceText;
		if (data.status !== undefined) episode.status = data.status;

		if (data.pipeline) {
			if (data.pipeline.step1ResearchBrief !== undefined) {
				episode.pipeline.step1ResearchBrief = data.pipeline.step1ResearchBrief;
			}
			if (data.pipeline.step2Outline !== undefined) {
				episode.pipeline.step2Outline = data.pipeline.step2Outline;
			}
			if (data.pipeline.step3FullScript !== undefined) {
				episode.pipeline.step3FullScript = data.pipeline.step3FullScript;
			}
			if (data.pipeline.cleanNarrationText !== undefined) {
				episode.pipeline.cleanNarrationText = data.pipeline.cleanNarrationText;
			}
			if (data.pipeline.step5Metadata !== undefined) {
				episode.pipeline.step5Metadata = data.pipeline.step5Metadata;
			}
		}

		if (data.heygen) {
			if (data.heygen.avatarId !== undefined) {
				episode.heygen.avatarId = data.heygen.avatarId;
			}
			if (data.heygen.voiceId !== undefined) {
				episode.heygen.voiceId = data.heygen.voiceId;
			}
		}

		if (data.beatUpdate) {
			const { beatIndex, ...fields } = data.beatUpdate;
			const targetBeat = episode.beats.find(
				(beat) => beat.beatIndex === beatIndex,
			);
			if (!targetBeat) {
				return NextResponse.json(
					{ error: `Beat at beatIndex ${beatIndex} not found` },
					{ status: 404 },
				);
			}

			if (fields.sectionName !== undefined) {
				targetBeat.sectionName = fields.sectionName;
			}
			if (fields.narratorText !== undefined) {
				targetBeat.narratorText = fields.narratorText;
			}
			if (fields.sfxCue !== undefined) targetBeat.sfxCue = fields.sfxCue;
			if (fields.mood !== undefined) targetBeat.mood = fields.mood;
			if (fields.visualSource !== undefined) {
				targetBeat.visualSource = fields.visualSource;
			}
			if (fields.avatarLayout !== undefined) {
				targetBeat.avatarLayout = fields.avatarLayout;
			}
			if (fields.lowerThirdText !== undefined) {
				targetBeat.lowerThirdText = fields.lowerThirdText;
			}
			if (fields.archivalSearch !== undefined) {
				targetBeat.archivalSearch = fields.archivalSearch;
			}
			if (fields.kenBurnsMotion !== undefined) {
				targetBeat.kenBurnsMotion = fields.kenBurnsMotion;
			}
			if (fields.googleFlow !== undefined) {
				targetBeat.googleFlow = fields.googleFlow;
			}
			if (fields.candidates !== undefined) {
				targetBeat.candidates = fields.candidates;
			}
			if (fields.selectedAssetUrl !== undefined) {
				targetBeat.selectedAssetUrl = fields.selectedAssetUrl;
			}
			if (fields.cachedBlobUrl !== undefined) {
				targetBeat.cachedBlobUrl = fields.cachedBlobUrl;
			}
			if (fields.mediaStartSeconds !== undefined) {
				targetBeat.mediaStartSeconds = fields.mediaStartSeconds;
			}
			if (fields.uploadedMediaType !== undefined) {
				targetBeat.uploadedMediaType = fields.uploadedMediaType;
			}
			if (fields.overlayStartOffsetSec !== undefined) {
				targetBeat.overlayStartOffsetSec = fields.overlayStartOffsetSec;
			}
			if (fields.overlayDurationSec !== undefined) {
				targetBeat.overlayDurationSec = fields.overlayDurationSec;
			}
			if (fields.startFrame !== undefined) {
				targetBeat.startFrame = fields.startFrame;
			}
			if (fields.endFrame !== undefined) {
				targetBeat.endFrame = fields.endFrame;
			}
		}

		if (data.bulkBeatAction === "SET_ALL_STATIC") {
			for (const beat of episode.beats) {
				beat.kenBurnsMotion = "STATIC";
			}
		} else if (data.bulkBeatAction === "RESET_ALL_AVATAR") {
			for (const beat of episode.beats) {
				beat.visualSource = "AVATAR";
				beat.avatarLayout = "FULLSCREEN";
				beat.kenBurnsMotion = "STATIC";
			}
		}

		await episode.save();
		return NextResponse.json({ episode }, { status: 200 });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to update episode";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

export async function DELETE(_req: Request, context: RouteContext) {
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
		const deleted = await Episode.findByIdAndDelete(parsedId.data).lean();
		if (!deleted) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json(
			{ deleted: true, id: parsedId.data },
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to delete episode";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
