import {
	getArchivalUserAgent,
	type ArchivalCandidate,
	type ArchivalSearchOptions,
} from "./types";

interface IASearchDoc {
	identifier?: string;
	title?: string;
	creator?: string | string[];
	date?: string;
}

interface IAMetadataFile {
	name?: string;
	format?: string;
	size?: string;
	source?: string;
}

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const VIDEO_EXTENSIONS = [".mp4"];

function pickBestFile(
	files: IAMetadataFile[],
	mediaType: "image" | "video",
): IAMetadataFile | null {
	const extensions = mediaType === "video" ? VIDEO_EXTENSIONS : IMAGE_EXTENSIONS;

	const eligible = files.filter((file) => {
		const name = (file.name ?? "").toLowerCase();
		if (!name || name.includes("__ia_thumb") || name.includes("_thumb")) {
			return false;
		}
		return extensions.some((ext) => name.endsWith(ext));
	});

	if (eligible.length === 0) return null;

	// Prefer original/h.264 MP4s or medium-high-res images (avoid tiny files or giant >300MB raw files)
	eligible.sort((a, b) => {
		const aFormat = (a.format ?? "").toLowerCase();
		const bFormat = (b.format ?? "").toLowerCase();
		if (mediaType === "video") {
			const aMp4 = aFormat.includes("h.264") || aFormat.includes("mpeg4") ? 1 : 0;
			const bMp4 = bFormat.includes("h.264") || bFormat.includes("mpeg4") ? 1 : 0;
			if (aMp4 !== bMp4) return bMp4 - aMp4;
		}

		const aSize = Number.parseInt(a.size ?? "0", 10) || 0;
		const bSize = Number.parseInt(b.size ?? "0", 10) || 0;
		if (mediaType === "video") {
			// Prefer reasonable MP4 sizes (5MB–80MB) for fast sandbox rendering
			const score = (sz: number) =>
				sz > 0 && sz <= 80_000_000 ? sz : 10_000_000 / Math.max(1, sz);
			return score(bSize) - score(aSize);
		}
		// For images, prefer larger high-res stills up to 15MB
		const imgScore = (sz: number) =>
			sz > 0 && sz <= 15_000_000 ? sz : 1_000_000 / Math.max(1, sz);
		return imgScore(bSize) - imgScore(aSize);
	});

	return eligible[0] ?? null;
}

function encodeIaFilePath(fileName: string): string {
	return fileName
		.split("/")
		.map((segment) => encodeURIComponent(segment))
		.join("/");
}

/**
 * Queries Internet Archive advancedsearch.php and resolves direct playable .mp4
 * or high-res .jpg/.png file URLs via archive.org/metadata/{identifier}.
 */
export async function searchInternetArchive({
	query,
	mediaType,
	limit = 5,
	signal,
}: ArchivalSearchOptions): Promise<ArchivalCandidate[]> {
	const cleanedQuery = query.trim();
	if (!cleanedQuery) return [];

	const iaMediaType = mediaType === "video" ? "movies" : "image";
	const searchExpr = `(${cleanedQuery}) AND mediatype:${iaMediaType}`;

	const params = new URLSearchParams({
		q: searchExpr,
		"fl[]": "identifier",
		rows: String(Math.min(Math.max(limit * 2, 6), 12)),
		page: "1",
		output: "json",
	});
	params.append("fl[]", "title");
	params.append("fl[]", "creator");
	params.append("fl[]", "date");

	const searchRes = await fetch(
		`https://archive.org/advancedsearch.php?${params.toString()}`,
		{
			headers: {
				"User-Agent": getArchivalUserAgent(),
				Accept: "application/json",
			},
			signal,
			cache: "no-store",
		},
	);

	if (!searchRes.ok) {
		throw new Error(`Internet Archive search failed (${searchRes.status})`);
	}

	const searchJson = (await searchRes.json()) as {
		response?: { docs?: IASearchDoc[] };
	};
	const docs = searchJson.response?.docs ?? [];
	if (docs.length === 0) return [];

	const candidates: ArchivalCandidate[] = [];

	const metadataPromises = docs.slice(0, Math.min(docs.length, 8)).map(
		async (doc): Promise<ArchivalCandidate | null> => {
			const identifier = doc.identifier?.trim();
			if (!identifier) return null;

			try {
				const metaRes = await fetch(
					`https://archive.org/metadata/${encodeURIComponent(identifier)}`,
					{
						headers: {
							"User-Agent": getArchivalUserAgent(),
							Accept: "application/json",
						},
						signal,
						cache: "no-store",
					},
				);
				if (!metaRes.ok) return null;

				const metaJson = (await metaRes.json()) as {
					files?: IAMetadataFile[];
				};
				const files = metaJson.files ?? [];
				const bestFile = pickBestFile(files, mediaType);
				if (!bestFile?.name) return null;

				const directUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeIaFilePath(bestFile.name)}`;
				const thumbnailUrl = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;

				const creatorRaw = Array.isArray(doc.creator)
					? doc.creator.join(", ")
					: doc.creator;
				const attributionParts = [
					"Internet Archive",
					creatorRaw?.trim(),
					doc.date?.trim(),
				].filter(Boolean);

				return {
					url: directUrl,
					thumbnailUrl,
					sourceRepo: "INTERNET_ARCHIVE",
					title: doc.title?.trim() || identifier,
					mediaType,
					attribution: attributionParts.join(" · "),
				};
			} catch {
				return null;
			}
		},
	);

	const resolved = await Promise.all(metadataPromises);
	for (const item of resolved) {
		if (item) {
			candidates.push(item);
			if (candidates.length >= limit) break;
		}
	}

	return candidates;
}
