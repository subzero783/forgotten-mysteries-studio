import crypto from "node:crypto";
import {
	HEYGEN_SINGLE_SCENE_MAX_CHARS,
	HEYGEN_STUDIO_CHUNK_MAX_CHARS,
	splitScriptIntoChunks,
} from "./scriptChunker";

export {
	HEYGEN_SINGLE_SCENE_MAX_CHARS,
	HEYGEN_STUDIO_CHUNK_MAX_CHARS,
	splitScriptIntoChunks,
};

export interface CreateHeyGenVideoParams {
	narrationText: string;
	avatarId: string;
	voiceId?: string | null;
	episodeId: string;
	episodeTitle?: string;
	engine?: string | null;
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
 * non-localhost HTTPS origin; otherwise null (never sends localhost to HeyGen).
 */
export function resolvePublicHeyGenWebhookUrl(
	appUrlOverride?: string | null,
): string | null {
	const appUrl = (
		appUrlOverride !== undefined
			? appUrlOverride
			: process.env.NEXT_PUBLIC_APP_URL
	)?.trim();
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
 * Builds the HeyGen API v3 POST /v3/videos request payload.
 * - Scripts <= 4,500 chars use single-scene "type": "avatar".
 * - Scripts > 4,500 chars are chunked into <= 4,000-char segments using multi-scene
 *   "type": "studio" (outputs one seamless .mp4 with a single video_id).
 * Omits voice_id when unset, omits callback_url on non-HTTPS/localhost origins,
 * and includes engine only when HEYGEN_ENGINE is set.
 */
export function buildHeyGenV3CreatePayload(
	params: CreateHeyGenVideoParams,
	options?: { appUrl?: string | null; envEngine?: string | null },
): { payload: Record<string, unknown>; callbackUrl: string | null } {
	const callbackUrl = resolvePublicHeyGenWebhookUrl(options?.appUrl);
	const resolvedVoiceId = params.voiceId?.trim() || null;
	const resolvedEngine =
		params.engine?.trim() ||
		(options?.envEngine !== undefined
			? options.envEngine?.trim()
			: process.env.HEYGEN_ENGINE?.trim()) ||
		null;
	const trimmedScript = params.narrationText.trim();

	if (trimmedScript.length > HEYGEN_SINGLE_SCENE_MAX_CHARS) {
		const chunks = splitScriptIntoChunks(
			trimmedScript,
			HEYGEN_STUDIO_CHUNK_MAX_CHARS,
		);

		const scenes = chunks.map((chunk) => {
			const input: Record<string, unknown> = {
				type: "avatar",
				avatar_id: params.avatarId.trim(),
				script: chunk,
			};
			if (resolvedVoiceId) {
				input.voice_id = resolvedVoiceId;
			}
			if (resolvedEngine) {
				input.engine = { type: resolvedEngine };
			}
			return {
				type: "avatar_video",
				input,
			};
		});

		const studioPayload: Record<string, unknown> = {
			type: "studio",
			resolution: "1080p",
			aspect_ratio: "16:9",
			callback_id: params.episodeId,
			scenes,
		};

		if (params.episodeTitle?.trim()) {
			studioPayload.title = params.episodeTitle.trim();
		}
		if (callbackUrl) {
			studioPayload.callback_url = callbackUrl;
		}

		return { payload: studioPayload, callbackUrl };
	}

	const payload: Record<string, unknown> = {
		type: "avatar",
		avatar_id: params.avatarId.trim(),
		script: trimmedScript,
		resolution: "1080p",
		aspect_ratio: "16:9",
		callback_id: params.episodeId,
	};

	if (params.episodeTitle?.trim()) {
		payload.title = params.episodeTitle.trim();
	}
	if (resolvedVoiceId) {
		payload.voice_id = resolvedVoiceId;
	}
	if (callbackUrl) {
		payload.callback_url = callbackUrl;
	}
	if (resolvedEngine) {
		payload.engine = { type: resolvedEngine };
	}

	return { payload, callbackUrl };
}

/**
 * Triggers a 1080p 16:9 avatar narration video via HeyGen API v3 (POST /v3/videos).
 */
export async function createHeyGenVideo(
	params: CreateHeyGenVideoParams,
): Promise<CreateHeyGenVideoResult> {
	const apiKey = getHeyGenApiKey();
	const { payload, callbackUrl } = buildHeyGenV3CreatePayload(params);

	const response = await fetch(`${HEYGEN_API_BASE}/v3/videos`, {
		method: "POST",
		headers: {
			"x-api-key": apiKey,
			"Content-Type": "application/json",
			Accept: "application/json",
		},
		body: JSON.stringify(payload),
	});

	const rawText = await response.text();
	let json: {
		video_id?: string;
		error?: { message?: string; code?: string } | string;
		message?: string;
		data?: { video_id?: string };
	} = {};
	try {
		json = JSON.parse(rawText);
	} catch {
		// Handled below via response.ok check
	}

	if (!response.ok) {
		const errorDetail =
			(typeof json.message === "string" && json.message) ||
			(typeof json.error === "string" && json.error) ||
			(typeof json.error === "object" && json.error?.message) ||
			rawText.slice(0, 300);
		throw new Error(
			`HeyGen v3 video creation failed (${response.status}): ${errorDetail}`,
		);
	}

	const videoId = (json.data?.video_id ?? json.video_id)?.trim();
	if (!videoId) {
		throw new Error(
			`HeyGen v3 video creation succeeded without returning video_id: ${rawText.slice(0, 300)}`,
		);
	}

	return { videoId, callbackUrl };
}

interface RawHeyGenV3StatusData {
	status?: string;
	video_url?: string | null;
	duration?: number | null;
	error?: { message?: string; detail?: string } | string | null;
	failure_message?: string | null;
	message?: string | null;
}

/**
 * Parses a HeyGen v3 GET /v3/videos/{videoId} JSON payload into our normalized status object.
 */
export function parseHeyGenV3StatusResponse(json: {
	data?: RawHeyGenV3StatusData;
	status?: string;
	video_url?: string | null;
	duration?: number | null;
	error?: { message?: string; detail?: string } | string | null;
	failure_message?: string | null;
}): HeyGenVideoStatusResult {
	const data: RawHeyGenV3StatusData | undefined =
		json.data ?? (json.status !== undefined ? json : undefined);

	if (!data) {
		throw new Error("HeyGen v3 status response returned empty data.");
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
	} else if (
		typeof data.failure_message === "string" &&
		data.failure_message.trim().length > 0
	) {
		errorMessage = data.failure_message.trim();
	} else if (
		status === "FAILED" &&
		typeof data.message === "string" &&
		data.message.trim().length > 0
	) {
		errorMessage = data.message.trim();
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
 * Fetches current generation status for a HeyGen video via API v3 (GET /v3/videos/{videoId}).
 */
export async function getHeyGenVideoStatus(
	videoId: string,
): Promise<HeyGenVideoStatusResult> {
	const apiKey = getHeyGenApiKey();
	const url = `${HEYGEN_API_BASE}/v3/videos/${encodeURIComponent(videoId)}`;

	const response = await fetch(url, {
		method: "GET",
		headers: {
			"x-api-key": apiKey,
			Accept: "application/json",
		},
		cache: "no-store",
	});

	const rawText = await response.text();
	let json: {
		message?: string;
		data?: RawHeyGenV3StatusData;
		status?: string;
		video_url?: string | null;
		duration?: number | null;
		error?: { message?: string; detail?: string } | string | null;
		failure_message?: string | null;
	} = {};

	try {
		json = JSON.parse(rawText);
	} catch {
		// Handled below
	}

	if (!response.ok) {
		const detail =
			json.message ||
			(typeof json.error === "string" ? json.error : json.error?.message) ||
			rawText.slice(0, 300);
		throw new Error(
			`HeyGen v3 video status failed (${response.status}): ${detail}`,
		);
	}

	return parseHeyGenV3StatusResponse(json);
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
