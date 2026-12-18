import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	deduplicateAndFilterCandidates,
	searchArchivalMedia,
	type ArchivalCandidate,
	type ArchivalProviderFn,
} from "./index";

function makeCandidate(
	overrides: Partial<ArchivalCandidate> & { url: string },
): ArchivalCandidate {
	return {
		thumbnailUrl: "https://example.com/thumb.jpg",
		sourceRepo: "WIKIMEDIA",
		title: "Archival Document",
		mediaType: "image",
		attribution: "Wikimedia Commons · Public Domain",
		...overrides,
	};
}

describe("deduplicateAndFilterCandidates", () => {
	it("filters out non-https URLs and deduplicates identical URLs while preserving priority order", () => {
		const raw: ArchivalCandidate[] = [
			makeCandidate({
				url: "http://insecure.example.com/photo.jpg",
				sourceRepo: "LOC",
			}),
			makeCandidate({
				url: "javascript:alert(1)",
				sourceRepo: "LOC",
			}),
			makeCandidate({
				url: "https://archive.org/download/item1/photo.jpg",
				sourceRepo: "INTERNET_ARCHIVE",
				title: "First Priority Copy",
			}),
			makeCandidate({
				url: "https://archive.org/download/item1/photo.jpg",
				sourceRepo: "WIKIMEDIA",
				title: "Duplicate Copy",
			}),
			makeCandidate({
				url: "https://upload.wikimedia.org/photo2.jpg",
				thumbnailUrl: "http://insecure-thumb.example.com/t.jpg",
				sourceRepo: "WIKIMEDIA",
			}),
		];

		const cleaned = deduplicateAndFilterCandidates(raw);

		assert.equal(cleaned.length, 2);
		assert.equal(cleaned[0].url, "https://archive.org/download/item1/photo.jpg");
		assert.equal(cleaned[0].title, "First Priority Copy");
		assert.equal(cleaned[1].url, "https://upload.wikimedia.org/photo2.jpg");
		assert.equal(cleaned[1].thumbnailUrl, "");
	});
});

describe("searchArchivalMedia", () => {
	it("automatically triggers fallbackQuery when primaryQuery yields fewer than 3 valid candidates", async () => {
		const seenQueries: string[] = [];

		const mockWikimedia: ArchivalProviderFn = async ({ query }) => {
			seenQueries.push(query);
			if (query === "1953 secret memo") {
				return [
					makeCandidate({
						url: "https://upload.wikimedia.org/primary1.jpg",
						sourceRepo: "WIKIMEDIA",
					}),
				];
			}
			return [
				makeCandidate({
					url: "https://upload.wikimedia.org/primary1.jpg", // duplicate across fallback
					sourceRepo: "WIKIMEDIA",
				}),
				makeCandidate({
					url: "https://upload.wikimedia.org/fallback1.jpg",
					sourceRepo: "WIKIMEDIA",
				}),
				makeCandidate({
					url: "https://upload.wikimedia.org/fallback2.jpg",
					sourceRepo: "WIKIMEDIA",
				}),
			];
		};

		const result = await searchArchivalMedia({
			primaryQuery: "1953 secret memo",
			fallbackQuery: "1950s Washington archive",
			preferredRepo: "WIKIMEDIA",
			mediaType: "image",
			providers: {
				WIKIMEDIA: mockWikimedia,
			},
		});

		assert.equal(result.usedFallback, true);
		assert.deepEqual(seenQueries, [
			"1953 secret memo",
			"1950s Washington archive",
		]);
		assert.equal(result.candidates.length, 3);
		assert.deepEqual(
			result.candidates.map((c) => c.url),
			[
				"https://upload.wikimedia.org/primary1.jpg",
				"https://upload.wikimedia.org/fallback1.jpg",
				"https://upload.wikimedia.org/fallback2.jpg",
			],
		);
	});

	it("does not run fallbackQuery when primaryQuery returns >= 3 valid candidates", async () => {
		let callCount = 0;

		const mockLoc: ArchivalProviderFn = async () => {
			callCount++;
			return [
				makeCandidate({ url: "https://tile.loc.gov/1.jpg", sourceRepo: "LOC" }),
				makeCandidate({ url: "https://tile.loc.gov/2.jpg", sourceRepo: "LOC" }),
				makeCandidate({ url: "https://tile.loc.gov/3.jpg", sourceRepo: "LOC" }),
			];
		};

		const result = await searchArchivalMedia({
			primaryQuery: "cold war radar",
			fallbackQuery: "1950s military",
			preferredRepo: "LOC",
			mediaType: "image",
			providers: { LOC: mockLoc },
		});

		assert.equal(result.usedFallback, false);
		assert.equal(callCount, 1);
		assert.equal(result.candidates.length, 3);
	});

	it("handles provider errors and timeouts gracefully while returning results from healthy providers", async () => {
		const throwingProvider: ArchivalProviderFn = async () => {
			throw new Error("Upstream 503 Service Unavailable");
		};

		const slowTimeoutProvider: ArchivalProviderFn = async ({ signal }) => {
			return new Promise((resolve, reject) => {
				const timer = setTimeout(() => {
					resolve([
						makeCandidate({
							url: "https://archive.org/download/slow/item.jpg",
							sourceRepo: "INTERNET_ARCHIVE",
						}),
					]);
				}, 500);
				signal?.addEventListener("abort", () => {
					clearTimeout(timer);
					reject(new Error("Aborted"));
				});
			});
		};

		const healthyProvider: ArchivalProviderFn = async () => [
			makeCandidate({
				url: "https://cdn.pixabay.com/photo1.jpg",
				sourceRepo: "PIXABAY",
			}),
			makeCandidate({
				url: "https://cdn.pixabay.com/photo2.jpg",
				sourceRepo: "PIXABAY",
			}),
			makeCandidate({
				url: "https://cdn.pixabay.com/photo3.jpg",
				sourceRepo: "PIXABAY",
			}),
		];

		const result = await searchArchivalMedia({
			primaryQuery: "abandoned archive",
			preferredRepo: "INTERNET_ARCHIVE",
			repos: ["INTERNET_ARCHIVE", "LOC", "PIXABAY"],
			mediaType: "image",
			timeoutMs: 60,
			providers: {
				INTERNET_ARCHIVE: slowTimeoutProvider,
				LOC: throwingProvider,
				PIXABAY: healthyProvider,
			},
		});

		assert.equal(result.candidates.length, 3);
		assert.equal(result.candidates[0].sourceRepo, "PIXABAY");
		assert.equal(result.errors.length, 2);
		assert.ok(
			result.errors.some(
				(e) =>
					e.repo === "INTERNET_ARCHIVE" && /timed out/i.test(e.message),
			),
		);
		assert.ok(
			result.errors.some(
				(e) => e.repo === "LOC" && /503/.test(e.message),
			),
		);
	});

	it("excludes PIXABAY by default on historical searches unless explicitly selected in repos", async () => {
		let pixabayCalled = false;
		const mockPixabay: ArchivalProviderFn = async () => {
			pixabayCalled = true;
			return [
				makeCandidate({
					url: "https://cdn.pixabay.com/stock.jpg",
					sourceRepo: "PIXABAY",
				}),
			];
		};
		const mockWikimedia: ArchivalProviderFn = async () => [
			makeCandidate({
				url: "https://upload.wikimedia.org/historical.jpg",
				sourceRepo: "WIKIMEDIA",
			}),
		];

		const defaultRes = await searchArchivalMedia({
			primaryQuery: "Camp Century Greenland radar",
			preferredRepo: "ANY",
			mediaType: "image",
			providers: {
				WIKIMEDIA: mockWikimedia,
				PIXABAY: mockPixabay,
			},
		});

		assert.equal(pixabayCalled, false);
		assert.equal(defaultRes.candidates.length, 1);
		assert.equal(defaultRes.candidates[0].sourceRepo, "WIKIMEDIA");

		const explicitRes = await searchArchivalMedia({
			primaryQuery: "arctic storm",
			repos: ["PIXABAY"],
			mediaType: "image",
			providers: {
				WIKIMEDIA: mockWikimedia,
				PIXABAY: mockPixabay,
			},
		});

		assert.equal(pixabayCalled, true);
		assert.equal(explicitRes.candidates.length, 1);
		assert.equal(explicitRes.candidates[0].sourceRepo, "PIXABAY");
	});
});
