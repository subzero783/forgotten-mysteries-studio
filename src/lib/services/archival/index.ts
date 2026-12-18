import { searchInternetArchive } from "./internetArchive";
import { searchLibraryOfCongress } from "./loc";
import { searchPixabay } from "./pixabay";
import {
	isValidHttpsUrl,
	type ArchivalCandidate,
	type ArchivalMediaType,
	type ArchivalProviderFn,
	type ArchivalRepoKey,
	type PreferredRepo,
} from "./types";
import { searchWikimediaCommons } from "./wikimedia";

export * from "./types";

export const DEFAULT_ARCHIVAL_PROVIDERS: Record<
	ArchivalRepoKey,
	ArchivalProviderFn
> = {
	INTERNET_ARCHIVE: searchInternetArchive,
	LOC: searchLibraryOfCongress,
	WIKIMEDIA: searchWikimediaCommons,
	PIXABAY: searchPixabay,
};

export interface OrchestratedArchivalSearchParams {
	primaryQuery: string;
	fallbackQuery?: string;
	preferredRepo?: PreferredRepo;
	repos?: ArchivalRepoKey[];
	mediaType: ArchivalMediaType;
	limit?: number;
	minPrimaryResults?: number;
	timeoutMs?: number;
	providers?: Partial<Record<ArchivalRepoKey, ArchivalProviderFn>>;
}

export interface OrchestratedArchivalSearchResult {
	candidates: ArchivalCandidate[];
	usedFallback: boolean;
	errors: Array<{ repo: ArchivalRepoKey; message: string }>;
}

/**
 * Returns the ordered archival repositories to query.
 * When `explicitRepos` is omitted, historical searches prioritize WIKIMEDIA, LOC,
 * and INTERNET_ARCHIVE and exclude PIXABAY unless `preferredRepo === "PIXABAY"`
 * or the producer explicitly includes "PIXABAY" in `explicitRepos`.
 */
export function getOrderedRepos(
	preferredRepo: PreferredRepo = "ANY",
	mediaType: ArchivalMediaType = "image",
	explicitRepos?: ArchivalRepoKey[],
): ArchivalRepoKey[] {
	if (explicitRepos && explicitRepos.length > 0) {
		const unique = Array.from(new Set(explicitRepos));
		if (preferredRepo !== "ANY" && unique.includes(preferredRepo)) {
			return [
				preferredRepo,
				...unique.filter((repo) => repo !== preferredRepo),
			];
		}
		return unique;
	}

	const baseOrder: ArchivalRepoKey[] =
		mediaType === "video"
			? ["INTERNET_ARCHIVE", "WIKIMEDIA", "LOC"]
			: ["WIKIMEDIA", "LOC", "INTERNET_ARCHIVE"];

	if (preferredRepo === "ANY") {
		return baseOrder;
	}

	return [
		preferredRepo,
		...baseOrder.filter((repo) => repo !== preferredRepo),
	];
}

export function deduplicateAndFilterCandidates(
	candidates: ArchivalCandidate[],
): ArchivalCandidate[] {
	const seenUrls = new Set<string>();
	const valid: ArchivalCandidate[] = [];

	for (const candidate of candidates) {
		if (!isValidHttpsUrl(candidate.url)) continue;

		const normalizedUrl = candidate.url.trim();
		if (seenUrls.has(normalizedUrl)) continue;
		seenUrls.add(normalizedUrl);

		valid.push({
			...candidate,
			url: normalizedUrl,
			thumbnailUrl: isValidHttpsUrl(candidate.thumbnailUrl)
				? candidate.thumbnailUrl.trim()
				: "",
		});
	}

	return valid;
}

async function runProviderWithTimeout(
	repo: ArchivalRepoKey,
	providerFn: ArchivalProviderFn,
	query: string,
	mediaType: ArchivalMediaType,
	perProviderLimit: number,
	timeoutMs: number,
): Promise<{
	repo: ArchivalRepoKey;
	candidates: ArchivalCandidate[];
	error: string | null;
}> {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;

	const timeoutPromise = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller.abort();
			reject(new Error(`${repo} timed out after ${timeoutMs}ms`));
		}, timeoutMs);
	});

	try {
		const results = await Promise.race([
			providerFn({
				query,
				mediaType,
				limit: perProviderLimit,
				signal: controller.signal,
			}),
			timeoutPromise,
		]);
		return { repo, candidates: results, error: null };
	} catch (err) {
		const message =
			err instanceof Error ? err.message : `${repo} search failed`;
		return { repo, candidates: [], error: message };
	} finally {
		if (timer !== undefined) {
			clearTimeout(timer);
		}
	}
}

async function queryOrderedRepos(
	repos: ArchivalRepoKey[],
	providers: Partial<Record<ArchivalRepoKey, ArchivalProviderFn>>,
	query: string,
	mediaType: ArchivalMediaType,
	perProviderLimit: number,
	timeoutMs: number,
): Promise<{
	candidates: ArchivalCandidate[];
	errors: Array<{ repo: ArchivalRepoKey; message: string }>;
}> {
	const activeRepos = repos.filter(
		(repo): repo is ArchivalRepoKey => typeof providers[repo] === "function",
	);

	const outcomes = await Promise.all(
		activeRepos.map((repo) =>
			runProviderWithTimeout(
				repo,
				providers[repo] as ArchivalProviderFn,
				query,
				mediaType,
				perProviderLimit,
				timeoutMs,
			),
		),
	);

	const merged: ArchivalCandidate[] = [];
	const errors: Array<{ repo: ArchivalRepoKey; message: string }> = [];

	// Merge in repo priority order so preferredRepo results appear first
	for (const outcome of outcomes) {
		if (outcome.error) {
			errors.push({ repo: outcome.repo, message: outcome.error });
		}
		if (outcome.candidates.length > 0) {
			merged.push(...outcome.candidates);
		}
	}

	return {
		candidates: deduplicateAndFilterCandidates(merged),
		errors,
	};
}

/**
 * Orchestrates multi-repository archival search with preferredRepo priority,
 * per-provider AbortController timeouts, HTTPS-only URL filtering, URL deduplication,
 * and automatic fallbackQuery execution when primaryQuery returns < 3 valid candidates.
 */
export async function searchArchivalMedia({
	primaryQuery,
	fallbackQuery,
	preferredRepo = "ANY",
	repos,
	mediaType,
	limit = 8,
	minPrimaryResults = 3,
	timeoutMs = 8000,
	providers = DEFAULT_ARCHIVAL_PROVIDERS,
}: OrchestratedArchivalSearchParams): Promise<OrchestratedArchivalSearchResult> {
	const cleanedPrimary = primaryQuery.trim();
	const cleanedFallback = fallbackQuery?.trim() ?? "";

	if (!cleanedPrimary && !cleanedFallback) {
		return { candidates: [], usedFallback: false, errors: [] };
	}

	const orderedRepos = getOrderedRepos(preferredRepo, mediaType, repos);
	const perProviderLimit = Math.max(4, Math.ceil(limit / 2));

	const primaryRun = cleanedPrimary
		? await queryOrderedRepos(
				orderedRepos,
				providers,
				cleanedPrimary,
				mediaType,
				perProviderLimit,
				timeoutMs,
			)
		: { candidates: [], errors: [] };

	let combined = primaryRun.candidates;
	const allErrors = [...primaryRun.errors];
	let usedFallback = false;

	if (
		combined.length < minPrimaryResults &&
		cleanedFallback &&
		cleanedFallback.toLowerCase() !== cleanedPrimary.toLowerCase()
	) {
		usedFallback = true;
		const fallbackRun = await queryOrderedRepos(
			orderedRepos,
			providers,
			cleanedFallback,
			mediaType,
			perProviderLimit,
			timeoutMs,
		);
		combined = deduplicateAndFilterCandidates([
			...combined,
			...fallbackRun.candidates,
		]);
		allErrors.push(...fallbackRun.errors);
	}

	return {
		candidates: combined.slice(0, limit),
		usedFallback,
		errors: allErrors,
	};
}
