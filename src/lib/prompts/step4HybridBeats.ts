export interface Step4HybridBeatsPromptParams {
	step3FullScript: string;
}

export const STEP4_HYBRID_BEATS_SYSTEM_PROMPT =
	'You are a documentary visual director, cinematographer, and post-production supervisor for "Forgotten Mysteries." Output ONLY valid JSON matching the exact schema requested.';

export const STEP4_HYBRID_BEATS_TEMPLATE = `Act as a documentary visual director, cinematographer, and post-production supervisor for "Forgotten Mysteries."

Break the Step 3 narration script below into sequential visual beats (each beat spanning 1–3 sentences, roughly 6–12 seconds of narration, covering 100% of the spoken narration verbatim in exact order). Output ONLY a valid JSON array where each object represents one beat.

STRICT VISUAL MIX RULES (CRITICAL):
- Target Ratio across the full video:
  - 20%–30% "AVATAR" (Host on camera—use for the opening 5–8s hook, key transitions, major analytical points, and closing bridge).
  - 50%–60% "ARCHIVAL_VIDEO" or "ARCHIVAL_IMAGE" (Real historical photos, declassified scans, government newsreels, or public-domain footage).
  - MAX 4 to 6 total beats across the ENTIRE video as "GOOGLE_FLOW_HERO" (Reserve ONLY for high-impact atmospheric scenes or reconstructions where no archival footage exists).
- Never assign two "GOOGLE_FLOW_HERO" beats back-to-back.
- Advertiser-Safe: Zero graphic violence, gore, medical torture, or explicit abuse imagery. Communicate darkness and mystery through shadow, framing, architecture, and historical artifacts.
- No Garbled Text in AI Prompts: Never include readable words, titles, or legible text in \`googleFlow.imagePrompt\` (describe "aged manila folders, blacked-out redaction bars, and blurred, unreadable typewriter lines").

JSON SCHEMA FOR EACH BEAT:
{
  "beatIndex": 0,
  "sectionName": "Opening Hook",
  "narratorText": "Exact verbatim spoken text from Step 3 (exclude bracketed SECTION/Tone/SFX tags).",
  "sfxCue": "Optional SFX tag from script, or null",
  "mood": "e.g., Clandestine & Tense",
  "visualSource": "AVATAR | ARCHIVAL_VIDEO | ARCHIVAL_IMAGE | GOOGLE_FLOW_HERO",
  "avatarLayout": "FULLSCREEN | PIP_CORNER | NONE",
  "lowerThirdText": "Optional short archival citation/date (e.g., 'CIA Memo, April 1953') or null",
  "archivalSearch": {
    "primaryQuery": "2-4 clean keywords for Internet Archive / Wikimedia / LOC",
    "fallbackQuery": "Broader era/institution query",
    "preferredRepo": "INTERNET_ARCHIVE | WIKIMEDIA | LOC | PIXABAY | ANY"
  },
  "kenBurnsMotion": "STATIC | SLOW_ZOOM_IN | SLOW_ZOOM_OUT | PAN_LEFT | PAN_RIGHT (always default to STATIC unless subtle motion is specifically needed)",
  "googleFlow": {
    "imagePrompt": "Detailed 16:9 35mm documentary prompt with NO readable text (ONLY populate if visualSource is GOOGLE_FLOW_HERO, else null)",
    "animationPrompt": "Subtle mood-matched camera/ambient motion tailored to scene mood—never generic slow pan right for every shot (ONLY populate if visualSource is GOOGLE_FLOW_HERO, else null)"
  }
}
(Set \`archivalSearch\` to \`null\` for \`AVATAR\` and \`GOOGLE_FLOW_HERO\` beats, and set \`googleFlow\` to \`null\` for \`AVATAR\` and \`ARCHIVAL_*\` beats.)

Here is the Step 3 video script:
{{STEP3_FULL_SCRIPT}}`;

export function buildStep4HybridBeatsPrompt({
	step3FullScript,
}: Step4HybridBeatsPromptParams): string {
	return STEP4_HYBRID_BEATS_TEMPLATE.replace(
		"{{STEP3_FULL_SCRIPT}}",
		() => step3FullScript,
	);
}
