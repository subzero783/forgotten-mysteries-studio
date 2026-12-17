import crypto from "node:crypto";

export interface CreateHeyGenVideoParams {
	narrationText: string;
	avatarId: string;
	voiceId: string;
	episodeId: string;
}

export interface CreateHeyGenVideoResult {
	videoId: string;
	callbackUrl: string | null;
}

export interface HeyGenVideoStatusResult {
	status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
	videoUrl: string | null;
	durationSeconds: number | null;
	error: string | null;
}

const HEYGEN_API_BASE = "https://api.heygen.com";

function getHeyGenApiKey(): string {
	const apiKey = process.env.HEYGEN_API_KEY?.trim();
	if (!apiKey) {
		throw new Error(
			"HEYGEN_API_KEY is not set. Add it to .env.local (see .env.example).",
		);
	}
	return apiKey;
}

/**
 * Returns a public HTTPS webhook URL when NEXT_PUBLIC_APP_URL points to a
 * non-localhost HTTPS origin; otherwise null (rely on HeyGen dashboard webhook
 * config or local GET /api/episodes/[id]/heygen manual sync fallback).
 */
export function resolvePublicHeyGenWebhookUrl(): string | null {
	const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
	if (!appUrl) return null;

	try {
		const parsed = new URL(appUrl);
		const isLocalhost =
			parsed.hostname === "localhost" ||
			parsed.hostname === "127.0.0.1" ||
			parsed.hostname === "0.0.0.0";
		if (parsed.protocol !== "https:" || isLocalhost) {
			return null;
		}
		return `${parsed.origin}/api/webhooks/heygen`;
	} catch {
		return null;
	}
}

/**
 * Triggers a 1920x1080 avatar narration video via HeyGen API v2.
 */
export async function createHeyGenVideo({
	narrationText,
	avatarId,
	voiceId,
	episodeId,
}: CreateHeyGenVideoParams): Promise<CreateHeyGenVideoResult> {
	const apiKey = getHeyGenApiKey();
	const callbackUrl = resolvePublicHeyGenWebhookUrl();

	const payload: Record<string, unknown> = {
		video_inputs: [
			{
				character: {
					type: "avatar",
					avatar_id: avatarId,
					avatar_style: "normal",
				},
				voice: {
					type: "text",
					input_text: narrationText,
					voice_id: voiceId,
				},
			},
		],
		dimension: {
			width: 1920,
			height: 1080,
		},
		callback_id: episodeId,
	};

	if (callbackUrl) {
		payload.callback_url = callbackUrl;
	}

	const response = await fetch(`${HEYGEN_API_BASE}/v2/video/generate`, {
		method: "POST",
		headers: {
			"X-Api-Key": apiKey,
			"Content-Type": "application/json",
			Accept: "application/json",
		},
		body: JSON.stringify(payload),
	});

	const rawText = await response.text();
	let json: {
		error?: unknown;
		message?: string;
		data?: { video_id?: string };
	} = {};
	try {
		json = JSON.parse(rawText);
	} catch {
		// Handled below via response.ok check
	}

	if (!response.ok) {
		const detail =
			(typeof json.message === "string" && json.message) ||
			(typeof json.error === "string" && json.error) ||
			rawText.slice(0, 300);
		throw new Error(`HeyGen v2 generate failed (${response.status}): ${detail}`);
	}

	const videoId = json.data?.video_id?.trim();
	if (!videoId) {
		throw new Error(
			`HeyGen v2 generate succeeded without returning data.video_id: ${rawText.slice(0, 300)}`,
		);
	}

	return { videoId, callbackUrl };
}

/**
 * Fetches current generation status for a HeyGen video (used as manual sync fallback).
 */
export async function getHeyGenVideoStatus(
	videoId: string,
): Promise<HeyGenVideoStatusResult> {
	const apiKey = getHeyGenApiKey();
	const url = `${HEYGEN_API_BASE}/v1/video_status.get?video_id=${encodeURIComponent(videoId)}`;

	const response = await fetch(url, {
		method: "GET",
		headers: {
			"X-Api-Key": apiKey,
			Accept: "application/json",
		},
		cache: "no-store",
	});

	const rawText = await response.text();
	let json: {
		code?: number;
		message?: string;
		data?: {
			status?: string;
			video_url?: string | null;
			duration?: number | null;
			error?: { message?: string; detail?: string } | string | null;
		};
	} = {};

	try {
		json = JSON.parse(rawText);
	} catch {
		// Handled below
	}

	if (!response.ok) {
		const detail = json.message || rawText.slice(0, 300);
		throw new Error(
			`HeyGen video_status.get failed (${response.status}): ${detail}`,
		);
	}

	const data = json.data;
	if (!data) {
		throw new Error(
			`HeyGen video_status.get returned empty data: ${rawText.slice(0, 300)}`,
		);
	}

	const rawStatus = (data.status ?? "").toLowerCase();
	let status: HeyGenVideoStatusResult["status"] = "PENDING";
	if (rawStatus === "completed") {
		status = "COMPLETED";
	} else if (rawStatus === "failed") {
		status = "FAILED";
	} else if (rawStatus === "processing") {
		status = "PROCESSING";
	}

	let errorMessage: string | null = null;
	if (typeof data.error === "string" && data.error.trim().length > 0) {
		errorMessage = data.error.trim();
	} else if (data.error && typeof data.error === "object") {
		errorMessage =
			data.error.message || data.error.detail || JSON.stringify(data.error);
	}

	const durationSeconds =
		typeof data.duration === "number" && Number.isFinite(data.duration)
			? data.duration
			: null;

	return {
		status,
		videoUrl:
			typeof data.video_url === "string" && data.video_url.trim().length > 0
				? data.video_url.trim()
				: null,
		durationSeconds,
		error: errorMessage,
	};
}

/**
 * Verifies HeyGen's HMAC-SHA256 `signature` header against raw request body bytes
 * using constant-time comparison. Never throws on missing or malformed headers.
 */
export function verifyHeyGenSignature(
	rawBody: Buffer,
	signatureHeader: string | null,
	secret: string,
): boolean {
	if (!signatureHeader || !secret) {
		return false;
	}

	const normalizedHeader = signatureHeader.trim().toLowerCase();
	if (normalizedHeader.length === 0) {
		return false;
	}

	const computedHex = crypto
		.createHmac("sha256", secret)
		.update(new Uint8Array(rawBody))
		.digest("hex")
		.toLowerCase();

	const headerBytes = new Uint8Array(Buffer.from(normalizedHeader, "utf8"));
	const computedBytes = new Uint8Array(Buffer.from(computedHex, "utf8"));

	if (headerBytes.byteLength !== computedBytes.byteLength) {
		return false;
	}

	return crypto.timingSafeEqual(headerBytes, computedBytes);
}
