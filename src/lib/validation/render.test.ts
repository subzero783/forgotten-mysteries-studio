import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildDocumentaryPropsFromEpisode,
	calculateDocumentaryDurationInFrames,
	DocumentaryPropsSchema,
	validateEpisodeRenderReadiness,
	type ReadinessEpisodeInput,
} from "./render";

function makeReadyEpisode(): ReadinessEpisodeInput {
	return {
		_id: "507f1f77bcf86cd799439011",
		title: "The Missing 1953 Memorandum",
		heygen: {
			blobUrl: "https://abc.public.blob.vercel-storage.com/heygen.mp4",
			durationSeconds: 15,
		},
		beats: [
			{
				beatIndex: 0,
				sectionName: "Opening Hook",
				narratorText: "In April 1953, a single memorandum crossed a desk.",
				sfxCue: null,
				mood: "Clandestine & Tense",
				visualSource: "AVATAR",
				avatarLayout: "FULLSCREEN",
				lowerThirdText: null,
				kenBurnsMotion: "STATIC",
				selectedAssetUrl: null,
				cachedBlobUrl: null,
				startFrame: 0,
				endFrame: 150,
			},
			{
				beatIndex: 1,
				sectionName: "First Discovery",
				narratorText: "The archival scan revealed a redacted routing code.",
				sfxCue: "Paper folder sliding across desk",
				mood: "Cold & Bureaucratic",
				visualSource: "ARCHIVAL_IMAGE",
				avatarLayout: "PIP_CORNER",
				lowerThirdText: "CIA Memo · April 1953",
				kenBurnsMotion: "SLOW_ZOOM_IN",
				selectedAssetUrl: "https://upload.wikimedia.org/memo.jpg",
				cachedBlobUrl: null,
				startFrame: 150,
				endFrame: 300,
			},
			{
				beatIndex: 2,
				sectionName: "Major Revelation",
				narratorText: "Inside the basement vault, ninety percent was gone.",
				sfxCue: "Distant projector hum",
				mood: "Eerie & Unsettling",
				visualSource: "GOOGLE_FLOW_HERO",
				avatarLayout: "NONE",
				lowerThirdText: null,
				kenBurnsMotion: "STATIC",
				selectedAssetUrl:
					"https://abc.public.blob.vercel-storage.com/flow-hero-2.mp4",
				cachedBlobUrl:
					"https://abc.public.blob.vercel-storage.com/flow-hero-2.mp4",
				startFrame: 300,
				endFrame: 450,
			},
		],
	};
}

describe("DocumentaryPropsSchema & duration calculation", () => {
	it("builds and validates DocumentaryProps from a ready episode", () => {
		const episode = makeReadyEpisode();
		const props = buildDocumentaryPropsFromEpisode(episode);
		const parsed = DocumentaryPropsSchema.safeParse(props);

		assert.equal(parsed.success, true);
		assert.equal(calculateDocumentaryDurationInFrames(props), 450);
		assert.equal(props.beats[1].mediaType, "image");
		assert.equal(props.beats[2].mediaType, "video");
	});

	it("falls back to durationSeconds * 30 when beats have no endFrame", () => {
		const duration = calculateDocumentaryDurationInFrames({
			beats: [],
			durationSeconds: 12.2,
		});
		assert.equal(duration, 366);

		const minFloor = calculateDocumentaryDurationInFrames({
			beats: [],
			durationSeconds: 0.2,
		});
		assert.equal(minFloor, 30);
	});
});

describe("validateEpisodeRenderReadiness", () => {
	it("passes ready episode and identifies uncached archival beats for pre-flight mirroring", () => {
		const episode = makeReadyEpisode();
		const readiness = validateEpisodeRenderReadiness(episode);

		assert.equal(readiness.ready, true);
		assert.deepEqual(readiness.issues, []);
		assert.deepEqual(readiness.uncachedArchivalBeatIndices, [1]);
	});

	it("catches missing HeyGen Blob URL", () => {
		const episode = makeReadyEpisode();
		episode.heygen.blobUrl = null;

		const readiness = validateEpisodeRenderReadiness(episode);
		assert.equal(readiness.ready, false);
		assert.ok(readiness.issues.some((msg) => /heygen\.blobUrl/i.test(msg)));
	});

	it("catches unaligned frames (gap/overlap or non-zero start)", () => {
		const episode = makeReadyEpisode();
		episode.beats[1].startFrame = 160; // 10-frame gap after beat 0 endFrame=150

		const readiness = validateEpisodeRenderReadiness(episode);
		assert.equal(readiness.ready, false);
		assert.ok(readiness.issues.some((msg) => /gap\/overlap/i.test(msg)));
	});

	it("catches missing Google Flow Hero uploaded clip", () => {
		const episode = makeReadyEpisode();
		episode.beats[2].selectedAssetUrl = null;
		episode.beats[2].cachedBlobUrl = null;

		const readiness = validateEpisodeRenderReadiness(episode);
		assert.equal(readiness.ready, false);
		assert.ok(readiness.issues.some((msg) => /Google Flow Hero/i.test(msg)));
	});

	it("validates AI_IMAGE and UPLOADED_MEDIA asset readiness while allowing AVATAR without assets", () => {
		const episode = makeReadyEpisode();
		episode.beats[1].visualSource = "AI_IMAGE";
		episode.beats[1].selectedAssetUrl = null;
		episode.beats[1].cachedBlobUrl = null;
		episode.beats[2].visualSource = "UPLOADED_MEDIA";
		episode.beats[2].selectedAssetUrl = null;
		episode.beats[2].cachedBlobUrl = null;

		const failing = validateEpisodeRenderReadiness(episode);
		assert.equal(failing.ready, false);
		assert.ok(failing.issues.some((msg) => /Nano Banana 3/i.test(msg)));
		assert.ok(failing.issues.some((msg) => /Uploaded Media/i.test(msg)));

		episode.beats[1].cachedBlobUrl =
			"https://abc.public.blob.vercel-storage.com/nb3-beat-1.png";
		episode.beats[2].cachedBlobUrl =
			"https://abc.public.blob.vercel-storage.com/upload-beat-2.mp4";
		episode.beats[2].uploadedMediaType = "video";

		const passing = validateEpisodeRenderReadiness(episode);
		assert.equal(passing.ready, true);
		const props = buildDocumentaryPropsFromEpisode(episode);
		assert.equal(props.beats[1].mediaType, "image");
		assert.equal(props.beats[2].mediaType, "video");
	});
});
