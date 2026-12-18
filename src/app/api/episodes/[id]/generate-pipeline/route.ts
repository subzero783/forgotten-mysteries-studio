import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
	buildStep1ResearchPrompt,
	STEP1_RESEARCH_SYSTEM_PROMPT,
} from "@/lib/prompts/step1Research";
import {
	buildStep2OutlinePrompt,
	STEP2_OUTLINE_SYSTEM_PROMPT,
} from "@/lib/prompts/step2Outline";
import {
	buildStep3ScriptPrompt,
	STEP3_SCRIPT_SYSTEM_PROMPT,
} from "@/lib/prompts/step3Script";
import {
	buildStep4HybridBeatsPrompt,
	STEP4_HYBRID_BEATS_SYSTEM_PROMPT,
} from "@/lib/prompts/step4HybridBeats";
import {
	buildStep5MetadataPrompt,
	STEP5_METADATA_SYSTEM_PROMPT,
} from "@/lib/prompts/step5Metadata";
import { generateStructuredJson, generateText } from "@/lib/services/llm";
import { sanitizeScriptForHeyGen } from "@/lib/services/scriptSanitizer";
import { ObjectIdSchema } from "@/lib/validation/episode";
import {
	GeneratePipelineRequestSchema,
	Step4BeatsOutputSchema,
	Step5MetadataSchema,
} from "@/lib/validation/pipeline";
import { Episode, type IEpisodeBeat } from "@/models/Episode";

export const maxDuration = 300;

interface RouteContext {
	params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
	const { id } = await context.params;
	const parsedId = ObjectIdSchema.safeParse(id);
	if (!parsedId.success) {
		return NextResponse.json({ error: "Invalid episode ID" }, { status: 400 });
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

	const parsedReq = GeneratePipelineRequestSchema.safeParse(rawBody);
	if (!parsedReq.success) {
		return NextResponse.json(
			{ error: "Validation failed", details: parsedReq.error.issues },
			{ status: 400 },
		);
	}

	const startStep = parsedReq.data.startStep ?? 1;

	await connectToDatabase();
	const episode = await Episode.findById(parsedId.data);
	if (!episode) {
		return NextResponse.json({ error: "Episode not found" }, { status: 404 });
	}

	// Validate prerequisites when resuming from a later step
	if (startStep === 2 && !episode.pipeline.step1ResearchBrief.trim()) {
		return NextResponse.json(
			{ error: "Cannot start at Step 2: Step 1 research brief is missing." },
			{ status: 400 },
		);
	}
	if (startStep === 3 && !episode.pipeline.step2Outline.trim()) {
		return NextResponse.json(
			{ error: "Cannot start at Step 3: Step 2 outline is missing." },
			{ status: 400 },
		);
	}
	if (startStep === 4 && !episode.pipeline.step3FullScript.trim()) {
		return NextResponse.json(
			{ error: "Cannot start at Step 4: Step 3 full script is missing." },
			{ status: 400 },
		);
	}
	if (
		startStep === 5 &&
		(!episode.pipeline.step3FullScript.trim() ||
			!episode.pipeline.step1ResearchBrief.trim())
	) {
		return NextResponse.json(
			{
				error:
					"Cannot start at Step 5: Both Step 1 research brief and Step 3 full script are required.",
			},
			{ status: 400 },
		);
	}

	const completedSteps: number[] = [];
	let currentStep = startStep;

	try {
		episode.lastError = null;

		// Step 1: Evidence-grounded research brief
		if (startStep <= 1) {
			currentStep = 1;
			const researchBrief = await generateText({
				systemPrompt: STEP1_RESEARCH_SYSTEM_PROMPT,
				userPrompt: buildStep1ResearchPrompt({
					topic: episode.topic,
					sourceText: episode.sourceText,
				}),
				temperature: 0.4,
			});
			episode.pipeline.step1ResearchBrief = researchBrief;
			await episode.save();
			completedSteps.push(1);
		}

		// Step 2: 9-part documentary outline
		if (startStep <= 2) {
			currentStep = 2;
			const outline = await generateText({
				systemPrompt: STEP2_OUTLINE_SYSTEM_PROMPT,
				userPrompt: buildStep2OutlinePrompt({
					step1ResearchBrief: episode.pipeline.step1ResearchBrief,
					relatedVideoTopic: episode.relatedVideoTopic,
				}),
				temperature: 0.5,
			});
			episode.pipeline.step2Outline = outline;
			await episode.save();
			completedSteps.push(2);
		}

		// Step 3: Full tagged script + immediate HeyGen narration sanitization
		if (startStep <= 3) {
			currentStep = 3;
			const fullScript = await generateText({
				systemPrompt: STEP3_SCRIPT_SYSTEM_PROMPT,
				userPrompt: buildStep3ScriptPrompt({
					step2Outline: episode.pipeline.step2Outline,
				}),
				temperature: 0.65,
			});
			episode.pipeline.step3FullScript = fullScript;
			episode.pipeline.cleanNarrationText = sanitizeScriptForHeyGen(fullScript);
			await episode.save();
			completedSteps.push(3);
		}

		// Step 4: Hybrid visual beats JSON (Zod-validated w/ auto-retry)
		if (startStep <= 4) {
			currentStep = 4;
			const validatedBeats = await generateStructuredJson({
				systemPrompt: STEP4_HYBRID_BEATS_SYSTEM_PROMPT,
				userPrompt: buildStep4HybridBeatsPrompt({
					step3FullScript: episode.pipeline.step3FullScript,
				}),
				schema: Step4BeatsOutputSchema,
				temperature: 0.3,
				maxRetries: 3,
			});

			const episodeBeats: IEpisodeBeat[] = validatedBeats.map((beat) => ({
				beatIndex: beat.beatIndex,
				sectionName: beat.sectionName,
				narratorText: beat.narratorText,
				sfxCue: beat.sfxCue,
				mood: beat.mood,
				visualSource: beat.visualSource,
				avatarLayout: beat.avatarLayout,
				lowerThirdText: beat.lowerThirdText,
				archivalSearch: beat.archivalSearch,
				kenBurnsMotion: beat.kenBurnsMotion ?? "STATIC",
				googleFlow: beat.googleFlow,
				candidates: [],
				selectedAssetUrl: null,
				cachedBlobUrl: null,
				mediaStartSeconds: 0,
				uploadedMediaType: null,
				overlayStartOffsetSec: 0,
				overlayDurationSec: null,
				startFrame: 0,
				endFrame: 0,
			}));

			episode.beats = episodeBeats;
			await episode.save();
			completedSteps.push(4);
		}

		// Step 5: YouTube launch metadata JSON (Zod-validated w/ auto-retry)
		if (startStep <= 5) {
			currentStep = 5;
			const metadata = await generateStructuredJson({
				systemPrompt: STEP5_METADATA_SYSTEM_PROMPT,
				userPrompt: buildStep5MetadataPrompt({
					step3FullScript: episode.pipeline.step3FullScript,
					step1ResearchBrief: episode.pipeline.step1ResearchBrief,
					relatedVideoTopic: episode.relatedVideoTopic,
				}),
				schema: Step5MetadataSchema,
				temperature: 0.4,
				maxRetries: 3,
			});

			episode.pipeline.step5Metadata = metadata;
			episode.status = "SCRIPTED";
			episode.lastError = null;
			await episode.save();
			completedSteps.push(5);
		}

		return NextResponse.json(
			{ episode, completedSteps },
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Pipeline generation failed";
		episode.lastError = `Step ${currentStep} failed: ${message}`;
		await episode.save().catch(() => {});

		return NextResponse.json(
			{
				error: episode.lastError,
				failedStep: currentStep,
				completedSteps,
			},
			{ status: 500 },
		);
	}
}
