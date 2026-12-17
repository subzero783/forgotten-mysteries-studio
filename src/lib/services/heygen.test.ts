import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { verifyHeyGenSignature } from "./heygen";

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
