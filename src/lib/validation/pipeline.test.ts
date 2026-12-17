import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	Step4BeatsOutputSchema,
	Step5MetadataSchema,
	type Step4Beat,
} from "./pipeline";

function makeAvatarBeat(beatIndex: number): Step4Beat {
	return {
		beatIndex,
		sectionName: "Opening Hook",
		narratorText: `Spoken narration for beat ${beatIndex}.`,
		sfxCue: null,
		mood: "Clandestine & Tense",
		visualSource: "AVATAR",
		avatarLayout: "FULLSCREEN",
		lowerThirdText: null,
		archivalSearch: null,
		kenBurnsMotion: "STATIC",
		googleFlow: null,
	};
}

function makeArchivalBeat(beatIndex: number): Step4Beat {
	return {
		beatIndex,
		sectionName: "First Discovery",
		narratorText: `Archival narration for beat ${beatIndex}.`,
		sfxCue: "Paper folder sliding across desk",
		mood: "Cold & Bureaucratic",
		visualSource: "ARCHIVAL_IMAGE",
		avatarLayout: "NONE",
		lowerThirdText: "CIA Memo, April 1953",
		archivalSearch: {
			primaryQuery: "1953 declassified government memo",
			fallbackQuery: "1950s Washington archive document",
			preferredRepo: "PIXABAY",
		},
		kenBurnsMotion: "SLOW_ZOOM_IN",
		googleFlow: null,
	};
}

function makeFlowBeat(beatIndex: number): Step4Beat {
	return {
		beatIndex,
		sectionName: "Major Revelation",
		narratorText: `Atmospheric hero beat ${beatIndex}.`,
		sfxCue: "Distant projector hum",
		mood: "Eerie & Unsettling",
		visualSource: "GOOGLE_FLOW_HERO",
		avatarLayout: "NONE",
		lowerThirdText: null,
		archivalSearch: null,
		kenBurnsMotion: "STATIC",
		googleFlow: {
			imagePrompt:
				"16:9 35mm documentary still of aged manila folders with blacked-out redaction bars on a metal desk under tungsten light, no readable text",
			animationPrompt:
				"Subtle dust motes drifting through the overhead lamp beam with a gentle camera push toward the shadow line",
		},
	};
}

describe("Step4BeatsOutputSchema", () => {
	it("accepts valid 0-based sequential beats with <= 6 non-adjacent GOOGLE_FLOW_HERO beats", () => {
		const beats: Step4Beat[] = [
			makeAvatarBeat(0),
			makeFlowBeat(1),
			makeArchivalBeat(2),
			makeFlowBeat(3),
			makeArchivalBeat(4),
			makeFlowBeat(5),
			makeArchivalBeat(6),
			makeFlowBeat(7),
			makeArchivalBeat(8),
			makeFlowBeat(9),
			makeArchivalBeat(10),
			makeFlowBeat(11),
			makeAvatarBeat(12),
		];

		const result = Step4BeatsOutputSchema.safeParse(beats);
		assert.equal(result.success, true);
	});

	it("rejects non-0-based or non-sequential beatIndex", () => {
		const beats = [makeAvatarBeat(1), makeArchivalBeat(2)];
		const result = Step4BeatsOutputSchema.safeParse(beats);
		assert.equal(result.success, false);
		assert.match(result.error.issues[0].message, /0-based sequential/);
	});

	it("rejects more than 6 GOOGLE_FLOW_HERO beats", () => {
		const beats: Step4Beat[] = [];
		for (let i = 0; i < 7; i++) {
			beats.push(makeFlowBeat(i * 2));
			beats.push(makeArchivalBeat(i * 2 + 1));
		}

		const result = Step4BeatsOutputSchema.safeParse(beats);
		assert.equal(result.success, false);
		assert.ok(
			result.error.issues.some((issue) =>
				/At most 6 GOOGLE_FLOW_HERO/.test(issue.message),
			),
		);
	});

	it("rejects back-to-back GOOGLE_FLOW_HERO beats", () => {
		const beats = [makeAvatarBeat(0), makeFlowBeat(1), makeFlowBeat(2)];
		const result = Step4BeatsOutputSchema.safeParse(beats);
		assert.equal(result.success, false);
		assert.ok(
			result.error.issues.some((issue) =>
				/Back-to-back GOOGLE_FLOW_HERO/.test(issue.message),
			),
		);
	});

	it("enforces cross-field nullability for GOOGLE_FLOW_HERO and ARCHIVAL_*", () => {
		const badFlow = {
			...makeFlowBeat(0),
			googleFlow: null,
		};
		assert.equal(Step4BeatsOutputSchema.safeParse([badFlow]).success, false);

		const badArchival = {
			...makeArchivalBeat(0),
			archivalSearch: null,
		};
		assert.equal(
			Step4BeatsOutputSchema.safeParse([badArchival]).success,
			false,
		);
	});
});

describe("Step5MetadataSchema", () => {
	const validMetadata = {
		abPairs: [
			{
				title: "The 1953 Memo That Vanished From CIA Vaults",
				thumbnailText: "THE LOST FILES",
				thumbnailConcept:
					"Pairs a concrete date with a stark archival mystery phrase.",
			},
			{
				title: "Inside the Declassified 1953 Paper Trail",
				thumbnailText: "DECLASSIFIED",
			},
			{
				title: "What Happened to the Missing 1953 Records?",
				thumbnailText: "90% DESTROYED",
				thumbnailConcept:
					"Highlights the scale of the missing archive records.",
			},
		],
		backupTitles: [
			"The Forgotten Vault: Inside the 1953 Records",
			"Why Ninety Percent of These Files Disappeared",
		],
		description:
			"In April 1953, a single memorandum triggered a twenty-year paper trail.\n\n00:00 Opening Hook\n00:20 Central Question",
		chapters: [
			{ timestamp: "00:00", label: "Opening Hook" },
			{ timestamp: "00:20", label: "Central Question" },
		],
		tags: [
			"forgotten mysteries",
			"declassified history",
			"archival documentary",
			"1953 memo",
			"cold war archives",
		],
		thumbnailPrompt:
			"16:9 photorealistic documentary photograph of a single aged redaction-stamped folder on a dark steel desk, rule of thirds with clean dark negative space on the left, dramatic tungsten lighting, no readable text",
	};

	it("accepts valid Step 5 metadata including optional thumbnailConcept", () => {
		const result = Step5MetadataSchema.safeParse(validMetadata);
		assert.equal(result.success, true);
	});

	it("rejects comma-joined tags >= 500 characters", () => {
		const longTags = Array.from(
			{ length: 25 },
			(_, idx) => `declassified historical archive tag ${idx + 1}`,
		);
		assert.ok(longTags.join(",").length >= 500);

		const result = Step5MetadataSchema.safeParse({
			...validMetadata,
			tags: longTags,
		});
		assert.equal(result.success, false);
		assert.ok(
			result.error.issues.some((issue) => /under 500/.test(issue.message)),
		);
	});
});
