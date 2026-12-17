import { put } from "@vercel/blob";

export interface MirrorRemoteUrlOptions {
	sourceUrl: string;
	pathname: string;
	contentTypeFallback?: string;
	multipart?: boolean;
	headers?: Record<string, string>;
}

export interface MirrorRemoteUrlResult {
	blobUrl: string;
	pathname: string;
	contentType: string;
}

const DEFAULT_USER_AGENT =
	"ForgottenMysteriesStudio/1.0 (https://forgotten-mysteries.local)";

function getBlobToken(): string {
	const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
	if (!token) {
		throw new Error(
			"BLOB_READ_WRITE_TOKEN is not set. Add it to .env.local (see .env.example).",
		);
	}
	return token;
}

/**
 * Fetches a remote media URL (following redirects) and streams it directly
 * into Vercel Blob storage under a clean deterministic pathname.
 */
export async function mirrorRemoteUrlToBlob({
	sourceUrl,
	pathname,
	contentTypeFallback = "application/octet-stream",
	multipart = true,
	headers = {},
}: MirrorRemoteUrlOptions): Promise<MirrorRemoteUrlResult> {
	const token = getBlobToken();
	const userAgent =
		process.env.ARCHIVAL_USER_AGENT?.trim() || DEFAULT_USER_AGENT;

	const response = await fetch(sourceUrl, {
		method: "GET",
		redirect: "follow",
		headers: {
			"User-Agent": userAgent,
			...headers,
		},
		cache: "no-store",
	});

	if (!response.ok) {
		throw new Error(
			`Failed to fetch remote media (${response.status} ${response.statusText}) from ${sourceUrl}`,
		);
	}

	if (!response.body) {
		throw new Error(`Remote media response body was empty for ${sourceUrl}`);
	}

	const rawContentType = response.headers.get("content-type")?.split(";")[0]?.trim();
	const contentType =
		rawContentType && rawContentType !== "application/octet-stream"
			? rawContentType
			: contentTypeFallback;

	const uploaded = await put(pathname, response.body, {
		access: "public",
		addRandomSuffix: false,
		allowOverwrite: true,
		contentType,
		multipart,
		token,
	});

	return {
		blobUrl: uploaded.url,
		pathname: uploaded.pathname,
		contentType: uploaded.contentType,
	};
}
