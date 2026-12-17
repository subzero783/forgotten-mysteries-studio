import {
	getArchivalUserAgent,
	isValidHttpsUrl,
	stripHtmlTags,
	type ArchivalCandidate,
	type ArchivalSearchOptions,
} from "./types";

interface WikimediaExtMetadataField {
	value?: string;
}

interface WikimediaImageInfo {
	url?: string;
	thumburl?: string;
	mime?: string;
	extmetadata?: {
		Artist?: WikimediaExtMetadataField;
		LicenseShortName?: WikimediaExtMetadataField;
		ObjectName?: WikimediaExtMetadataField;
	};
}

interface WikimediaPage {
	title?: string;
	imageinfo?: WikimediaImageInfo[];
}

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);

/**
 * Queries Wikimedia Commons API (namespace 6 = File:) using ARCHIVAL_USER_AGENT.
 * Filters out SVGs, PDFs, TIFFs, and audio; extracts clean author + license attribution.
 */
export async function searchWikimediaCommons({
	query,
	mediaType,
	limit = 5,
	signal,
}: ArchivalSearchOptions): Promise<ArchivalCandidate[]> {
	const cleanedQuery = query.trim();
	if (!cleanedQuery) return [];

	const params = new URLSearchParams({
		action: "query",
		format: "json",
		generator: "search",
		gsrnamespace: "6",
		gsrsearch: cleanedQuery,
		gsrlimit: String(Math.min(Math.max(limit * 3, 12), 25)),
		prop: "imageinfo",
		iiprop: "url|extmetadata|mime",
		iiurlwidth: "1280",
	});

	const response = await fetch(
		`https://commons.wikimedia.org/w/api.php?${params.toString()}`,
		{
			headers: {
				"User-Agent": getArchivalUserAgent(),
				Accept: "application/json",
			},
			signal,
			cache: "no-store",
		},
	);

	if (!response.ok) {
		throw new Error(`Wikimedia Commons search failed (${response.status})`);
	}

	const json = (await response.json()) as {
		query?: { pages?: Record<string, WikimediaPage> };
	};

	const pages = Object.values(json.query?.pages ?? {});
	const candidates: ArchivalCandidate[] = [];

	for (const page of pages) {
		const info = page.imageinfo?.[0];
		if (!info) continue;

		const mime = (info.mime ?? "").toLowerCase();
		const isAllowedImage = ALLOWED_IMAGE_MIMES.has(mime);
		const isAllowedVideo = ALLOWED_VIDEO_MIMES.has(mime);

		if (mediaType === "video" && !isAllowedVideo) continue;
		if (mediaType === "image" && !isAllowedImage) continue;

		// Use 1280px thumburl for huge JPEGs/PNGs when available, else original URL
		const resolvedUrl =
			mediaType === "image" && isValidHttpsUrl(info.thumburl)
				? info.thumburl
				: info.url;

		if (!isValidHttpsUrl(resolvedUrl)) continue;

		const thumbnailUrl = isValidHttpsUrl(info.thumburl)
			? info.thumburl
			: mediaType === "image"
				? resolvedUrl
				: "";

		const artist = info.extmetadata?.Artist?.value
			? stripHtmlTags(info.extmetadata.Artist.value).slice(0, 80)
			: "";
		const license = info.extmetadata?.LicenseShortName?.value
			? stripHtmlTags(info.extmetadata.LicenseShortName.value)
			: "";

		const attributionParts = [
			"Wikimedia Commons",
			artist,
			license,
		].filter(Boolean);

		const cleanTitle = (page.title ?? "")
			.replace(/^File:/i, "")
			.replace(/\.[^.]+$/, "")
			.replace(/_/g, " ")
			.trim();

		candidates.push({
			url: resolvedUrl,
			thumbnailUrl,
			sourceRepo: "WIKIMEDIA",
			title: cleanTitle || "Wikimedia Commons File",
			mediaType: isAllowedVideo ? "video" : "image",
			attribution: attributionParts.join(" · "),
		});

		if (candidates.length >= limit) break;
	}

	return candidates;
}
