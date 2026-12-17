import {
	isValidHttpsUrl,
	type ArchivalCandidate,
	type ArchivalSearchOptions,
} from "./types";

interface PixabayPhotoHit {
	id?: number;
	tags?: string;
	largeImageURL?: string;
	webformatURL?: string;
	previewURL?: string;
	user?: string;
}

interface PixabayVideoVariant {
	url?: string;
	thumbnail?: string;
	width?: number;
	height?: number;
}

interface PixabayVideoHit {
	id?: number;
	tags?: string;
	user?: string;
	videos?: {
		large?: PixabayVideoVariant;
		medium?: PixabayVideoVariant;
		small?: PixabayVideoVariant;
	};
}

/**
 * Queries Pixabay Photo or Video REST API using PIXABAY_API_KEY.
 * Gracefully returns [] when PIXABAY_API_KEY is unset.
 * Note: Selected Pixabay assets should be mirrored to Vercel Blob (cachedBlobUrl)
 * to satisfy Pixabay's no-hotlinking / 24-hour URL expiry policy.
 */
export async function searchPixabay({
	query,
	mediaType,
	limit = 5,
	signal,
}: ArchivalSearchOptions): Promise<ArchivalCandidate[]> {
	const apiKey = process.env.PIXABAY_API_KEY?.trim();
	const cleanedQuery = query.trim();
	if (!apiKey || !cleanedQuery) {
		return [];
	}

	const perPage = String(Math.min(Math.max(limit * 2, 6), 20));

	if (mediaType === "video") {
		const params = new URLSearchParams({
			key: apiKey,
			q: cleanedQuery,
			per_page: perPage,
			safesearch: "true",
		});

		const response = await fetch(
			`https://pixabay.com/api/videos/?${params.toString()}`,
			{ signal, cache: "no-store" },
		);

		if (!response.ok) {
			throw new Error(`Pixabay video search failed (${response.status})`);
		}

		const json = (await response.json()) as { hits?: PixabayVideoHit[] };
		const candidates: ArchivalCandidate[] = [];

		for (const hit of json.hits ?? []) {
			// Prefer medium (1280px/1920px) or large HD MP4
			const variant =
				(hit.videos?.medium?.url ? hit.videos.medium : null) ??
				(hit.videos?.large?.url ? hit.videos.large : null) ??
				(hit.videos?.small?.url ? hit.videos.small : null);

			if (!variant || !isValidHttpsUrl(variant.url)) continue;

			const thumbnailUrl = isValidHttpsUrl(variant.thumbnail)
				? variant.thumbnail
				: "";

			candidates.push({
				url: variant.url,
				thumbnailUrl,
				sourceRepo: "PIXABAY",
				title: hit.tags?.trim() || `Pixabay Video #${hit.id ?? ""}`.trim(),
				mediaType: "video",
				attribution: hit.user
					? `Pixabay · ${hit.user}`
					: "Pixabay Content License",
			});

			if (candidates.length >= limit) break;
		}

		return candidates;
	}

	const params = new URLSearchParams({
		key: apiKey,
		q: cleanedQuery,
		image_type: "photo",
		orientation: "horizontal",
		per_page: perPage,
		safesearch: "true",
	});

	const response = await fetch(`https://pixabay.com/api/?${params.toString()}`, {
		signal,
		cache: "no-store",
	});

	if (!response.ok) {
		throw new Error(`Pixabay photo search failed (${response.status})`);
	}

	const json = (await response.json()) as { hits?: PixabayPhotoHit[] };
	const candidates: ArchivalCandidate[] = [];

	for (const hit of json.hits ?? []) {
		const resolvedUrl = hit.largeImageURL || hit.webformatURL;
		if (!isValidHttpsUrl(resolvedUrl)) continue;

		const thumbnailUrl = isValidHttpsUrl(hit.webformatURL)
			? hit.webformatURL
			: isValidHttpsUrl(hit.previewURL)
				? hit.previewURL
				: resolvedUrl;

		candidates.push({
			url: resolvedUrl,
			thumbnailUrl,
			sourceRepo: "PIXABAY",
			title: hit.tags?.trim() || `Pixabay Photo #${hit.id ?? ""}`.trim(),
			mediaType: "image",
			attribution: hit.user
				? `Pixabay · ${hit.user}`
				: "Pixabay Content License",
		});

		if (candidates.length >= limit) break;
	}

	return candidates;
}
