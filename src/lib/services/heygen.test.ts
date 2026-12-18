import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
	buildHeyGenV3CreatePayload,
	parseHeyGenV3StatusResponse,
	splitScriptIntoChunks,
	verifyHeyGenSignature,
} from "./heygen";

describe("splitScriptIntoChunks", () => {
	it("splits a 7,000+ character multi-paragraph script into <= 4,000-char chunks with zero text lost", () => {
		const paragraphs = Array.from({ length: 22 }, (_, idx) => {
			return `Section ${idx + 1}: In April 1953, archival investigators uncovered a declassified memorandum linking fourteen regional bank transfers to a vaulted warehouse in Maryland. Witness statements conflicted on who authorized the destruction of the original ledgers twenty years later, yet the surviving voucher numbers confirm the timeline beyond reasonable doubt.`;
		});
		const fullScript = paragraphs.join("\n\n");
		assert.ok(
			fullScript.length > 7000,
			`Expected test script > 7000 chars, got ${fullScript.length}`,
		);

		const chunks = splitScriptIntoChunks(fullScript, 4000);
		assert.ok(chunks.length >= 2);
		for (const chunk of chunks) {
			assert.ok(chunk.length > 0);
			assert.ok(
				chunk.length <= 4000,
				`Chunk exceeded 4000 chars (${chunk.length})`,
			);
		}

		// Rejoining chunks with paragraph breaks preserves the entire script verbatim
		assert.equal(chunks.join("\n\n"), fullScript);
	});

	it("falls back to sentence boundaries when a single paragraph exceeds maxChars", () => {
		const singleLongParagraph = Array.from(
			{ length: 60 },
			(_, idx) =>
				`Sentence ${idx + 1} documents a verified archival finding from the 1953 ledger.`,
		).join(" ");
		assert.ok(singleLongParagraph.length > 4000);

		const chunks = splitScriptIntoChunks(singleLongParagraph, 4000);
		assert.ok(chunks.length >= 2);
		for (const chunk of chunks) {
			assert.ok(chunk.length > 0 && chunk.length <= 4000);
		}
		assert.equal(chunks.join(" "), singleLongParagraph);
	});
});

describe("buildHeyGenV3CreatePayload", () => {
	it("builds a complete HeyGen v3 payload with voice_id, engine, and public HTTPS callback_url", () => {
		const { payload, callbackUrl } = buildHeyGenV3CreatePayload(
			{
				avatarId: "avatar_123",
				voiceId: "voice_456",
				narrationText: "In April 1953, a memorandum vanished.",
				episodeId: "507f1f77bcf86cd799439011",
				episodeTitle: "The Missing 1953 Memo",
			},
			{
				appUrl: "https://studio.forgottenmysteries.com",
				envEngine: "heygen-avatar-6",
			},
		);

		assert.equal(
			callbackUrl,
			"https://studio.forgottenmysteries.com/api/webhooks/heygen",
		);
		assert.deepEqual(payload, {
			type: "avatar",
			avatar_id: "avatar_123",
			script: "In April 1953, a memorandum vanished.",
			voice_id: "voice_456",
			title: "The Missing 1953 Memo",
			resolution: "1080p",
			aspect_ratio: "16:9",
			callback_id: "507f1f77bcf86cd799439011",
			callback_url: "https://studio.forgottenmysteries.com/api/webhooks/heygen",
			engine: { type: "heygen-avatar-6" },
		});
	});

	it("omits voice_id, engine, and localhost callback_url when unset or local", () => {
		const { payload, callbackUrl } = buildHeyGenV3CreatePayload(
			{
				avatarId: "avatar_123",
				voiceId: "",
				narrationText: "Clean narration script.",
				episodeId: "507f1f77bcf86cd799439011",
				episodeTitle: "Local Dev Episode",
			},
			{
				appUrl: "http://localhost:3000",
				envEngine: "",
			},
		);

		assert.equal(callbackUrl, null);
		assert.equal("voice_id" in payload, false);
		assert.equal("engine" in payload, false);
		assert.equal("callback_url" in payload, false);
		assert.equal(payload.resolution, "1080p");
		assert.equal(payload.aspect_ratio, "16:9");
	});

	it('switches automatically to multi-scene "type": "studio" when script exceeds 4,500 chars', () => {
		const longScript = Array.from(
			{ length: 20 },
			(_, idx) =>
				`Paragraph ${idx + 1}: Declassified archival records from 1953 trace a series of unexplained disbursements across multiple federal accounts, raising questions that congressional investigators could only partially reconstruct from surviving microfiche reels and sworn depositions.`,
		).join("\n\n");
		assert.ok(longScript.length > 4500);

		const { payload, callbackUrl } = buildHeyGenV3CreatePayload(
			{
				avatarId: "avatar_123",
				voiceId: "voice_456",
				narrationText: longScript,
				episodeId: "507f1f77bcf86cd799439011",
				episodeTitle: "Long 8-Minute Mystery",
			},
			{
				appUrl: "https://studio.forgottenmysteries.com",
				envEngine: "avatar_iv",
			},
		);

		assert.equal(
			callbackUrl,
			"https://studio.forgottenmysteries.com/api/webhooks/heygen",
		);
		assert.equal(payload.type, "studio");
		assert.equal(payload.title, "Long 8-Minute Mystery");
		assert.equal(payload.resolution, "1080p");
		assert.equal(payload.aspect_ratio, "16:9");
		assert.equal(payload.callback_id, "507f1f77bcf86cd799439011");
		assert.equal(
			payload.callback_url,
			"https://studio.forgottenmysteries.com/api/webhooks/heygen",
		);

		const scenes = payload.scenes as Array<{
			type: string;
			input: {
				type: string;
				avatar_id: string;
				script: string;
				voice_id?: string;
				engine?: { type: string };
			};
		}>;
		assert.ok(Array.isArray(scenes) && scenes.length >= 2);
		for (const scene of scenes) {
			assert.equal(scene.type, "avatar_video");
			assert.equal(scene.input.type, "avatar");
			assert.equal(scene.input.avatar_id, "avatar_123");
			assert.equal(scene.input.voice_id, "voice_456");
			assert.deepEqual(scene.input.engine, { type: "avatar_iv" });
			assert.ok(scene.input.script.length <= 4000);
		}
	});
});

describe("parseHeyGenV3StatusResponse", () => {
	it("parses completed v3 status payload wrapped in data", () => {
		const parsed = parseHeyGenV3StatusResponse({
			data: {
				status: "completed",
				video_url: "https://files.heygen.ai/v3/video.mp4",
				duration: 442.5,
				error: null,
			},
		});

		assert.deepEqual(parsed, {
			status: "COMPLETED",
			videoUrl: "https://files.heygen.ai/v3/video.mp4",
			durationSeconds: 442.5,
			error: null,
		});
	});

	it("parses failed v3 status payload with failure_message or error object", () => {
		const parsed = parseHeyGenV3StatusResponse({
			data: {
				status: "failed",
				video_url: null,
				duration: null,
				error: { message: "Avatar quota exceeded" },
			},
		});

		assert.deepEqual(parsed, {
			status: "FAILED",
			videoUrl: null,
			durationSeconds: null,
			error: "Avatar quota exceeded",
		});
	});

	it("maps pending and processing statuses cleanly", () => {
		assert.equal(
			parseHeyGenV3StatusResponse({ status: "processing" }).status,
			"PROCESSING",
		);
		assert.equal(
			parseHeyGenV3StatusResponse({ status: "pending" }).status,
			"PENDING",
		);
	});
});

describe("verifyHeyGenSignature", () => {
	const secret = "whsec_test_signing_secret_12345";
	const rawBody = Buffer.from(
		JSON.stringify({
			event_type: "avatar_video.success",
			event_data: {
				video_id: "vid_abc123",
				url: "https://files.heygen.ai/video.mp4",
			},
		}),
		"utf8",
	);

	const validSig = crypto
		.createHmac("sha256", secret)
		.update(new Uint8Array(rawBody))
		.digest("hex");

	it("returns true for a valid HMAC-SHA256 hex signature (case-insensitive)", () => {
		assert.equal(verifyHeyGenSignature(rawBody, validSig, secret), true);
		assert.equal(
			verifyHeyGenSignature(rawBody, validSig.toUpperCase(), secret),
			true,
		);
	});

	it("returns false when raw body is tampered by a single byte", () => {
		const tamperedBody = Buffer.from(
			rawBody.toString("utf8").replace("vid_abc123", "vid_abc124"),
			"utf8",
		);
		assert.equal(verifyHeyGenSignature(tamperedBody, validSig, secret), false);
	});

	it("returns false for missing, empty, or wrong-length signature headers without throwing", () => {
		assert.equal(verifyHeyGenSignature(rawBody, null, secret), false);
		assert.equal(verifyHeyGenSignature(rawBody, "", secret), false);
		assert.equal(verifyHeyGenSignature(rawBody, "short_sig", secret), false);
		assert.equal(
			verifyHeyGenSignature(rawBody, `${validSig}extra`, secret),
			false,
		);
	});

	it("returns false for a mismatched secret", () => {
		assert.equal(
			verifyHeyGenSignature(rawBody, validSig, "whsec_wrong_secret"),
			false,
		);
	});
});
