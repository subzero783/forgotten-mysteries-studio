import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Step5Metadata } from "@/lib/validation/pipeline";
import type { ITranscriptWord } from "@/models/Episode";
import {
	alignBeatsToTranscript,
	normalizeTextToTokens,
	syncChaptersFromBeats,
	type AlignableBeat,
} from "./alignment";

function buildTimedWords(
	tokens: string[],
	wordDurationMs = 400,
	gapMs = 50,
	startOffsetMs = 0,
): ITranscriptWord[] {
	let cursor = startOffsetMs;
	return tokens.map((word) => {
		const startMs = cursor;
		const endMs = cursor + wordDurationMs;
		cursor = endMs + gapMs;
		return { word, startMs, endMs };
	});
}

describe("normalizeTextToTokens", () => {
	it("normalizes years, percentages, contractions, and punctuation consistently", () => {
		assert.deepEqual(normalizeTextToTokens("In 1953, they didn't log 90%."), [
			"in",
			"nineteen",
			"fifty",
			"three",
			"they",
			"did",
			"not",
			"log",
			"ninety",
			"percent",
		]);
	});
});

describe("alignBeatsToTranscript", () => {
	it("produces zero gaps, zero overlaps, and exact 0..totalFrames coverage", () => {
		const beats: AlignableBeat[] = [
			{
				beatIndex: 0,
				sectionName: "Opening Hook",
				narratorText: "In April 1953 a single memorandum crossed a desk.",
				startFrame: 0,
				endFrame: 0,
			},
			{
				beatIndex: 1,
				sectionName: "Central Question",
				narratorText: "Why did the agency destroy ninety percent of the records?",
				startFrame: 0,
				endFrame: 0,
			},
			{
				beatIndex: 2,
				sectionName: "Historical Background",
				narratorText: "That question leads straight into a forgotten warehouse.",
				startFrame: 0,
				endFrame: 0,
			},
		];

		const words = buildTimedWords(
			[
				"In",
				"April",
				"nineteen",
				"fifty-three,",
				"a",
				"single",
				"memorandum",
				"crossed",
				"a",
				"desk.",
				"Why",
				"did",
				"the",
				"agency",
				"destroy",
				"90%",
				"of",
				"the",
				"records?",
				"That",
				"question",
				"leads",
				"straight",
				"into",
				"a",
				"forgotten",
				"warehouse.",
			],
			400,
			100,
		);

		const durationSeconds = 14.0;
		const result = alignBeatsToTranscript(beats, words, durationSeconds, 30);

		assert.equal(result.totalFrames, 420);
		assert.equal(result.beats.length, 3);
		assert.equal(result.beats[0].startFrame, 0);
		assert.equal(result.beats[2].endFrame, 420);
		assert.ok(result.matchedWordRatio > 0.9);

		for (let i = 0; i < result.beats.length; i++) {
			assert.ok(
				result.beats[i].endFrame > result.beats[i].startFrame,
				`Beat ${i} must have positive duration`,
			);
			if (i > 0) {
				assert.equal(
					result.beats[i].startFrame,
					result.beats[i - 1].endFrame,
					`Zero gap/overlap invariant failed between beats ${i - 1} and ${i}`,
				);
			}
		}

		// Beat 0 ends near word 9 ("desk." at 4900ms -> ~147 frames)
		assert.ok(
			result.beats[0].endFrame >= 140 && result.beats[0].endFrame <= 160,
			`Expected beat 0 endFrame near 148, got ${result.beats[0].endFrame}`,
		);
	});

	it("handles fuzzy mismatches, skipped words, and contractions without losing sync", () => {
		const beats: AlignableBeat[] = [
			{
				beatIndex: 0,
				sectionName: "Opening Hook",
				narratorText: "They didn't keep a master ledger in 1953.",
				startFrame: 0,
				endFrame: 0,
			},
			{
				beatIndex: 1,
				sectionName: "First Discovery",
				narratorText: "Only scattered bank vouchers survived the fire.",
				startFrame: 0,
				endFrame: 0,
			},
		];

		// Transcript expands contraction, omits "master", uses typo "vouchrs"
		const words = buildTimedWords(
			[
				"They",
				"did",
				"not",
				"keep",
				"a",
				"ledger",
				"in",
				"nineteen",
				"fifty",
				"three.",
				"Only",
				"scattered",
				"bank",
				"vouchrs",
				"survived",
				"the",
				"fire.",
			],
			500,
			100,
		);

		const result = alignBeatsToTranscript(beats, words, 11.0, 30);

		assert.equal(result.beats[0].startFrame, 0);
		assert.equal(result.beats[0].endFrame, result.beats[1].startFrame);
		assert.equal(result.beats[1].endFrame, 330);
		assert.ok(result.matchedWordRatio > 0.8);
		// Word 9 ("three.") ends at 5900ms, word 10 ("Only") starts at 6000ms -> ~179 frames
		assert.ok(
			result.beats[0].endFrame >= 170 && result.beats[0].endFrame <= 190,
		);
	});

	it("enforces the minimum 15-frame beat floor when total duration allows", () => {
		const beats: AlignableBeat[] = [
			{
				beatIndex: 0,
				sectionName: "Opening Hook",
				narratorText: "Short.",
				startFrame: 0,
				endFrame: 0,
			},
			{
				beatIndex: 1,
				sectionName: "Opening Hook",
				narratorText: "Tiny.",
				startFrame: 0,
				endFrame: 0,
			},
			{
				beatIndex: 2,
				sectionName: "Conclusion",
				narratorText: "A much longer closing narration segment.",
				startFrame: 0,
				endFrame: 0,
			},
		];

		// First two words happen within 100ms (3 frames)
		const words: ITranscriptWord[] = [
			{ word: "Short.", startMs: 0, endMs: 50 },
			{ word: "Tiny.", startMs: 60, endMs: 110 },
			{ word: "A", startMs: 120, endMs: 300 },
			{ word: "much", startMs: 320, endMs: 600 },
			{ word: "longer", startMs: 620, endMs: 1000 },
			{ word: "closing", startMs: 1020, endMs: 1500 },
			{ word: "narration", startMs: 1520, endMs: 2200 },
			{ word: "segment.", startMs: 2220, endMs: 3000 },
		];

		const result = alignBeatsToTranscript(beats, words, 4.0, 30);
		assert.equal(result.totalFrames, 120);

		for (const beat of result.beats) {
			assert.ok(
				beat.endFrame - beat.startFrame >= 15,
				`Beat ${beat.beatIndex} fell below 15-frame floor (${beat.endFrame - beat.startFrame})`,
			);
		}
		assert.equal(result.beats[0].startFrame, 0);
		assert.equal(result.beats[0].endFrame, result.beats[1].startFrame);
		assert.equal(result.beats[1].endFrame, result.beats[2].startFrame);
		assert.equal(result.beats[2].endFrame, 120);
	});
});

describe("syncChaptersFromBeats", () => {
	it("updates step5Metadata.chapters and replaces estimated chapter timestamps in description", () => {
		const alignedBeats: AlignableBeat[] = [
			{
				beatIndex: 0,
				sectionName: "Opening Hook",
				narratorText: "Hook beat 1.",
				startFrame: 0,
				endFrame: 270, // 0:09
			},
			{
				beatIndex: 1,
				sectionName: "Opening Hook",
				narratorText: "Hook beat 2.",
				startFrame: 270,
				endFrame: 660, // 0:22
			},
			{
				beatIndex: 2,
				sectionName: "Central Question",
				narratorText: "Question beat.",
				startFrame: 660, // 00:22
				endFrame: 1350, // 0:45
			},
			{
				beatIndex: 3,
				sectionName: "First Discovery",
				narratorText: "Discovery beat.",
				startFrame: 1350, // 00:45
				endFrame: 3900, // 2:10
			},
			{
				beatIndex: 4,
				sectionName: "Conclusion",
				narratorText: "Closing beat.",
				startFrame: 3900, // 02:10
				endFrame: 4500,
			},
		];

		const metadata: Step5Metadata = {
			abPairs: [
				{ title: "Title A", thumbnailText: "LOST FILES" },
				{ title: "Title B", thumbnailText: "DECLASSIFIED" },
				{ title: "Title C", thumbnailText: "REAL OR MYTH?" },
			],
			backupTitles: ["Backup 1", "Backup 2"],
			description: [
				"In April 1953, a single memorandum vanished.",
				"",
				"Chapters:",
				"00:00 Opening Hook",
				"00:20 Central Question",
				"01:30 First Discovery",
				"06:35 Conclusion",
				"",
				"Historical Sources:",
				"- National Archives Record Group 263",
			].join("\n"),
			chapters: [
				{ timestamp: "00:00", label: "Opening Hook" },
				{ timestamp: "00:20", label: "Central Question" },
			],
			tags: ["forgotten mysteries", "declassified history"],
			thumbnailPrompt: "16:9 dark archival desk still with no readable text",
		};

		const synced = syncChaptersFromBeats(alignedBeats, metadata, 30);
		assert.ok(synced);
		assert.deepEqual(synced.chapters, [
			{ timestamp: "00:00", label: "Opening Hook" },
			{ timestamp: "00:22", label: "Central Question" },
			{ timestamp: "00:45", label: "First Discovery" },
			{ timestamp: "02:10", label: "Conclusion" },
		]);

		assert.equal(
			synced.description,
			[
				"In April 1953, a single memorandum vanished.",
				"",
				"Chapters:",
				"00:00 Opening Hook",
				"00:22 Central Question",
				"00:45 First Discovery",
				"02:10 Conclusion",
				"",
				"Historical Sources:",
				"- National Archives Record Group 263",
			].join("\n"),
		);
	});
});
