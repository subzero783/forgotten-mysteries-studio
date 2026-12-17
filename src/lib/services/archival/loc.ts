import {
	getArchivalUserAgent,
	isValidHttpsUrl,
	type ArchivalCandidate,
	type ArchivalSearchOptions,
} from "./types";

interface LocSearchResult {
	title?: string;
	image_url?: string[];
	date?: string;
	contributor?: string[];
	id?: string;
}

function normalizeToHttps(rawUrl: string): string | null {
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("//")) return `https:${trimmed}`;
	if (trimmed.startsWith("http://")) return `https://${trimmed.slice(7)}`;
	return isValidHttpsUrl(trimmed) ? trimmed : null;
}

function scoreLocImageUrl(url: string): number {
	const lower = url.toLowerCase();
	if (lower.endsWith(".svg") || lower.endsWith(".gif")) return -100;

	let score = 0;
	if (lower.includes(".jpg") || lower.includes(".jpeg") || lower.includes(".png")) {
		score += 30;
	}
	// Prefer IIIF full/pct:100 or high-res derivative over small thumbnails
	if (lower.includes("/pct:100/") || lower.includes("/full/")) score += 50;
	if (lower.includes("r.jpg") || lower.includes("v.jpg")) score += 40;
	if (lower.includes("u.jpg")) score += 45;
	if (lower.includes("t.jpg") || lower.includes("thumb") || lower.includes("pct:12")) {
		score -= 40;
	}

	// Parse explicit width hints like _150px or /1200,
	const widthMatch = lower.match(/(?:_|\/)(\d{3,4})(?:px|,)/);
	if (widthMatch) {
		const width = Number.parseInt(widthMatch[1], 10);
		score += Math.min(width / 20, 60);
	}

	return score;
}

/**
 * Queries Library of Congress JSON Search API for historical prints, photographs,
 * maps, and archival stills, preferring highest-resolution JPEG/PNG derivatives.
 */
export async function searchLibraryOfCongress({
	query,
	mediaType,
	limit = 5,
	signal,
}: ArchivalSearchOptions): Promise<ArchivalCandidate[]> {
	const cleanedQuery = query.trim();
	if (!cleanedQuery) return [];

	// LoC JSON search primarily serves high-res archival photographs, prints, and maps
	const formatSegment = mediaType === "video" ? "film-and-videos" : "photos";
	const params = new URLSearchParams({
		q: cleanedQuery,
		fo: "json",
		c: String(Math.min(Math.max(limit * 2, 8), 20)),
		at: "results",
	});

	const response = await fetch(
		`https://www.loc.gov/${formatSegment}/?${params.toString()}`,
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
		throw new Error(`Library of Congress search failed (${response.status})`);
	}

	const json = (await response.json()) as { results?: LocSearchResult[] };
	const results = json.results ?? [];
	const candidates: ArchivalCandidate[] = [];

	for (const item of results) {
		const imageUrls = (item.image_url ?? [])
			.map(normalizeToHttps)
			.filter((u): u is string => u !== null)
			.filter((u) => scoreLocImageUrl(u) > -50);

		if (imageUrls.length === 0) continue;

		const sorted = [...imageUrls].sort(
			(a, b) => scoreLocImageUrl(b) - scoreLocImageUrl(a),
		);
		const bestUrl = sorted[0];
		const thumbUrl = sorted[sorted.length - 1] ?? bestUrl;

		const attributionParts = [
			"Library of Congress",
			item.contributor?.[0]?.trim(),
			item.date?.trim(),
		].filter(Boolean);

		candidates.push({
			url: bestUrl,
			thumbnailUrl: thumbUrl,
			sourceRepo: "LOC",
			title: item.title?.trim() || "Library of Congress Archival Item",
			// LoC search returns archival stills/thumbnails directly usable as image assets
			mediaType: "image",
			attribution: attributionParts.join(" · "),
		});

		if (candidates.length >= limit) break;
	}

	return candidates;
}
