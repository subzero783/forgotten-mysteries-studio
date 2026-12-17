export interface Step5MetadataPromptParams {
	step3FullScript: string;
	step1ResearchBrief: string;
	relatedVideoTopic: string;
}

export const STEP5_METADATA_SYSTEM_PROMPT =
	'You are a YouTube documentary strategist and SEO specialist for the channel "Forgotten Mysteries." Output ONLY a single valid JSON object matching the Step5Metadata schema.';

export const STEP5_METADATA_TEMPLATE = `Act as a YouTube documentary strategist and SEO specialist for the channel "Forgotten Mysteries."

Using the final script and Step 1 research brief below, generate the complete YouTube launch package as a single valid JSON object matching our \`Step5Metadata\` schema:
1. \`abPairs\` (exactly 3 combinations ready for YouTube Studio Test & Compare):
   - \`title\`: Short, punchy, evidence-focused, under 60 characters. Communicate a specific program/event, a recognizable institution or historical anchor, and an intriguing central question. Avoid clickbait conspiracy claims unsupported by the script.
   - \`thumbnailText\`: Exactly 2 to 4 words in ALL CAPS that complement (do not repeat) the title (e.g., "THE LOST FILES", "REAL OR MYTH?", "DECLASSIFIED").
   - \`thumbnailConcept\`: Brief 1-sentence note on how the pairing works.
2. \`backupTitles\`: Exactly 2 additional backup title ideas under 60 characters.
3. \`description\`: Cleanly formatted YouTube description containing:
   - The Hook (2–3 sentences opening immediately with the central documented mystery)
   - The Overview (1 short paragraph without spoiling the major revelation)
   - Chapters (starting with 00:00 matching the 9 sections)
   - Historical Sources & Archival References (bullet list pulled from Step 1)
   - Related Investigation & Engagement (point to {{RELATED_VIDEO_TOPIC}} + ask one specific evidence-focused question)
4. \`chapters\`: Array of \`{ timestamp, label }\` matching the 9 sections starting at \`00:00\`.
5. \`tags\`: Array of 20–25 targeted SEO tags blending broad documentary/history terms with exact names, agencies, dates, and long-tail queries (strictly under 500 total characters when comma-joined).
6. \`thumbnailPrompt\`: One highly detailed 16:9 photorealistic documentary AI image prompt—single dominant visual anchor, rule of thirds with clean dark negative space on one side reserved for 2–4 words of text, high-contrast lighting readable on mobile, advertiser-safe, and NO text or readable lettering inside the image.

Here are the script and research brief:
{{STEP3_FULL_SCRIPT}}

{{STEP1_RESEARCH_BRIEF}}`;

export function buildStep5MetadataPrompt({
	step3FullScript,
	step1ResearchBrief,
	relatedVideoTopic,
}: Step5MetadataPromptParams): string {
	const relatedTopic =
		relatedVideoTopic.trim() || "our next declassified historical investigation";
	return STEP5_METADATA_TEMPLATE.replace(
		"{{RELATED_VIDEO_TOPIC}}",
		() => relatedTopic,
	)
		.replace("{{STEP3_FULL_SCRIPT}}", () => step3FullScript)
		.replace("{{STEP1_RESEARCH_BRIEF}}", () => step1ResearchBrief);
}
