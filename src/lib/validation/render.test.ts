import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	buildDocumentaryPropsFromEpisode,
	calculateDocumentaryDurationInFrames,
	DocumentaryPropsSchema,
	resolveOverlayWindows,
	validateEpisodeRenderReadiness,
	type OverlayTimingBeat,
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

describe("resolveOverlayWindows", () => {
	const baseBeats: OverlayTimingBeat[] = [
		{
			beatIndex: 0,
			visualSource: "AVATAR",
			avatarLayout: "FULLSCREEN",
			selectedAssetUrl: null,
			cachedBlobUrl: null,
			startFrame: 0,
			endFrame: 150, // 0s - 5s
		},
		{
			beatIndex: 1,
			visualSource: "ARCHIVAL_IMAGE",
			avatarLayout: "NONE",
			selectedAssetUrl: "https://upload.wikimedia.org/a.jpg",
			cachedBlobUrl: "https://blob.example/a.jpg",
			overlayStartOffsetSec: 0,
			overlayDurationSec: null,
			startFrame: 150,
			endFrame: 390, // 5s - 13s (8s beat)
		},
		{
			beatIndex: 2,
			visualSource: "AVATAR",
			avatarLayout: "FULLSCREEN",
			selectedAssetUrl: null,
			cachedBlobUrl: null,
			startFrame: 390,
			endFrame: 600, // 13s - 20s (7s avatar beat)
		},
		{
			beatIndex: 3,
			visualSource: "AI_IMAGE",
			avatarLayout: "PIP_CORNER",
			selectedAssetUrl: "https://blob.example/nb3.png",
			cachedBlobUrl: "https://blob.example/nb3.png",
			overlayStartOffsetSec: 0,
			overlayDurationSec: null,
			startFrame: 600,
			endFrame: 900, // 20s - 30s
		},
	];

	it("matches beat startFrame..endFrame by default (Match Beat)", () => {
		const windows = resolveOverlayWindows(baseBeats, 900, 30);
		assert.equal(windows.length, 2);
		assert.equal(windows[0].beatIndex, 1);
		assert.equal(windows[0].from, 150);
		assert.equal(windows[0].end, 390);
		assert.equal(windows[0].durationInFrames, 240);
		assert.equal(windows[0].extendsPastBeat, false);
		assert.equal(windows[0].clampedByNextOverlay, false);

		assert.equal(windows[1].beatIndex, 3);
		assert.equal(windows[1].from, 600);
		assert.equal(windows[1].end, 900);
	});

	it("ends early when overlayDurationSec is shorter than the beat", () => {
		const beats = baseBeats.map((b) =>
			b.beatIndex === 1 ? { ...b, overlayDurationSec: 4 } : b,
		);
		const windows = resolveOverlayWindows(beats, 900, 30);
		assert.equal(windows[0].from, 150);
		assert.equal(windows[0].end, 270); // 150 + 4 * 30
		assert.equal(windows[0].durationInFrames, 120);
		assert.equal(windows[0].extendsPastBeat, false);
	});

	it("extends cleanly across subsequent AVATAR beats when overlayDurationSec is longer than the beat", () => {
		const beats = baseBeats.map((b) =>
			b.beatIndex === 1 ? { ...b, overlayDurationSec: 12 } : b,
		);
		const windows = resolveOverlayWindows(beats, 900, 30);
		assert.equal(windows[0].from, 150);
		assert.equal(windows[0].end, 510); // 150 + 12 * 30 (holds 4s into AVATAR beat #2)
		assert.equal(windows[0].durationInFrames, 360);
		assert.equal(windows[0].extendsPastBeat, true);
		assert.equal(windows[0].clampedByNextOverlay, false);
	});

	it("applies overlayStartOffsetSec delay and clamps automatically before the next non-Avatar cutaway", () => {
		const beats = baseBeats.map((b) =>
			b.beatIndex === 1
				? { ...b, overlayStartOffsetSec: 2, overlayDurationSec: 20 }
				: b,
		);
		// Beat 1 starts at 150 + 60 = 210; desired end = 210 + 600 = 810,
		// but Beat 3 (next non-Avatar overlay) starts at 600 -> clamped cleanly to 600!
		const windows = resolveOverlayWindows(beats, 900, 30);
		assert.equal(windows[0].from, 210);
		assert.equal(windows[0].end, 600);
		assert.equal(windows[0].durationInFrames, 390);
		assert.equal(windows[0].extendsPastBeat, true);
		assert.equal(windows[0].clampedByNextOverlay, true);
		assert.ok(windows[0].end <= windows[1].from);
	});
});
