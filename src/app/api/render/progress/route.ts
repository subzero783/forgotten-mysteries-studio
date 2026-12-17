import { getRenderProgress } from "@remotion/vercel";
import { del } from "@vercel/blob";
import { Sandbox } from "@vercel/sandbox";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongodb";
import { RenderProgressQuerySchema } from "@/lib/validation/render";
import { Episode } from "@/models/Episode";

async function safelyStopSandbox(sandboxId: string): Promise<void> {
	try {
		const sandbox = await Sandbox.get({ sandboxId });
		await sandbox.stop();
	} catch (error) {
		console.warn(
			`[Render Progress] Non-fatal error stopping sandbox ${sandboxId}:`,
			error,
		);
	}
}

/**
 * GET /api/render/progress?episodeId=...
 * Polls @remotion/vercel getRenderProgress({ sandboxId, cmdId }), persists progress
 * to MongoDB, stops the sandbox upon done/error, and records final outputBlobUrl.
 */
export async function GET(req: Request) {
	try {
		const { searchParams } = new URL(req.url);
		const parsed = RenderProgressQuerySchema.safeParse({
			episodeId: searchParams.get("episodeId"),
		});

		if (!parsed.success) {
			return NextResponse.json(
				{ error: "Invalid or missing episodeId query parameter" },
				{ status: 400 },
			);
		}

		await connectToDatabase();
		const episode = await Episode.findById(parsed.data.episodeId);
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		const { sandboxId, cmdId, stage } = episode.render;
		if (!sandboxId || !cmdId) {
			return NextResponse.json(
				{
					episode,
					render: episode.render,
					rawStage: stage.toLowerCase(),
				},
				{ status: 200 },
			);
		}

		// Avoid polling an already-finished or stopped sandbox
		if (stage === "DONE" || stage === "ERROR" || stage === "EXPIRED") {
			return NextResponse.json(
				{
					episode,
					render: episode.render,
					rawStage: stage.toLowerCase(),
				},
				{ status: 200 },
			);
		}

		const progressResult = await getRenderProgress({ sandboxId, cmdId });

		switch (progressResult.stage) {
			case "starting": {
				episode.render.stage = "STARTING";
				episode.render.progress = Math.min(
					99,
					Math.max(0, Math.round(progressResult.overallProgress * 100)),
				);
				break;
			}
			case "opening-browser":
			case "selecting-composition":
			case "render-progress":
			case "uploading": {
				episode.render.stage = "RENDERING";
				episode.render.progress = Math.min(
					99,
					Math.max(0, Math.round(progressResult.overallProgress * 100)),
				);
				break;
			}
			case "done": {
				episode.render.stage = "DONE";
				episode.render.progress = 100;
				episode.render.outputBlobUrl = progressResult.url;
				episode.render.error = null;
				episode.render.completedAt = new Date();
				episode.status = "COMPLETED";
				episode.lastError = null;
				await safelyStopSandbox(sandboxId);
				break;
			}
			case "error": {
				episode.render.stage = "ERROR";
				episode.render.error = progressResult.message;
				episode.status = "FAILED";
				episode.lastError = `Render failed: ${progressResult.message}`;
				await safelyStopSandbox(sandboxId);
				break;
			}
			case "expired": {
				episode.render.stage = "EXPIRED";
				episode.render.error = "Render sandbox expired before completion.";
				episode.status = "FAILED";
				episode.lastError = "Render sandbox expired before completion.";
				break;
			}
		}

		await episode.save();

		return NextResponse.json(
			{
				episode,
				render: episode.render,
				rawStage: progressResult.stage,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to check render progress";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}

/**
 * DELETE /api/render/progress?episodeId=...
 * Deletes an existing rendered output MP4 from Vercel Blob via del() and resets render state.
 */
export async function DELETE(req: Request) {
	try {
		const { searchParams } = new URL(req.url);
		const parsed = RenderProgressQuerySchema.safeParse({
			episodeId: searchParams.get("episodeId"),
		});

		if (!parsed.success) {
			return NextResponse.json(
				{ error: "Invalid or missing episodeId query parameter" },
				{ status: 400 },
			);
		}

		await connectToDatabase();
		const episode = await Episode.findById(parsed.data.episodeId);
		if (!episode) {
			return NextResponse.json(
				{ error: "Episode not found" },
				{ status: 404 },
			);
		}

		const oldOutputUrl = episode.render.outputBlobUrl;
		if (oldOutputUrl) {
			const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
			if (!token) {
				return NextResponse.json(
					{ error: "BLOB_READ_WRITE_TOKEN is not configured" },
					{ status: 500 },
				);
			}
			await del(oldOutputUrl, { token });
		}

		episode.render = {
			sandboxId: null,
			cmdId: null,
			progress: 0,
			stage: "IDLE",
			outputBlobUrl: null,
			error: null,
			startedAt: null,
			completedAt: null,
		};
		if (episode.status === "COMPLETED") {
			episode.status = "ASSETS_REVIEW";
		}

		await episode.save();

		return NextResponse.json(
			{
				deleted: Boolean(oldOutputUrl),
				deletedUrl: oldOutputUrl,
				episode,
			},
			{ status: 200 },
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Failed to delete rendered export";
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
