import type {
	ArchivalCandidate,
	PreferredRepo,
} from "@/lib/validation/pipeline";

export type { ArchivalCandidate, PreferredRepo };

export type ArchivalMediaType = "image" | "video";

export type ArchivalRepoKey = Exclude<PreferredRepo, "ANY">;

export interface ArchivalSearchOptions {
	query: string;
	mediaType: ArchivalMediaType;
	limit?: number;
	signal?: AbortSignal;
}

export type ArchivalProviderFn = (
	options: ArchivalSearchOptions,
) => Promise<ArchivalCandidate[]>;

export const DEFAULT_ARCHIVAL_USER_AGENT =
	"ForgottenMysteriesStudio/1.0 (https://forgotten-mysteries.local)";

export function getArchivalUserAgent(): string {
	return process.env.ARCHIVAL_USER_AGENT?.trim() || DEFAULT_ARCHIVAL_USER_AGENT;
}

export function isValidHttpsUrl(url: string | null | undefined): url is string {
	if (!url || typeof url !== "string") return false;
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:";
	} catch {
		return false;
	}
}

export function stripHtmlTags(input: string): string {
	return input
		.replace(/<[^>]*>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}
