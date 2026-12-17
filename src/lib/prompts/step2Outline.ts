export interface Step2OutlinePromptParams {
	step1ResearchBrief: string;
	relatedVideoTopic: string;
}

export const STEP2_OUTLINE_SYSTEM_PROMPT =
	'You are an investigative documentary story producer for the YouTube channel "Forgotten Mysteries."';

export const STEP2_OUTLINE_TEMPLATE = `Using ONLY the verified information and distinctions from the research brief below, outline a tight, high-retention documentary script for "Forgotten Mysteries."

Strict Constraints:
- Target Runtime: 7:00 to 7:45 (MUST NOT exceed 8:00).
- Reading Level: Clear, conversational investigative narration (~8th-grade reading level).
- No Fluff: Do NOT include a channel intro, logo animation pause, "welcome back," subscription request, or slow backstory before presenting the central mystery.
- Editorial Credibility: Clearly distinguish documented evidence from disputed claims or allegations. Avoid sensationalist conspiracy framing.

Structure the outline strictly into these 9 documentary beats with bullet points detailing the exact facts, transitions, and intended emotional mood for each section:
1. Opening Hook (0:00–0:20) — Purpose: Immediately introduce the single most intriguing documented discovery or anomaly to lock in viewers before the 30-second drop-off point. Deliverable: Write this opening hook out word-for-word (40–50 words) + specify the mood.
2. Central Question (0:20–0:40) — Purpose: Clearly state the mystery the viewer is about to investigate and what the evidence will examine.
3. Historical Background (0:40–1:30) — Purpose: Concisely establish when, where, and why this happened—only the context strictly needed to understand the evidence.
4. First Discovery (1:30–2:45) — Purpose: Present the first verified piece of archival evidence, record, or historical turning point.
5. Investigation (2:45–4:15) — Purpose: Follow the paper trail, deepen the mystery, and introduce competing explanations or institutional responses.
6. Major Revelation (4:15–5:35) — Purpose: Deliver the strongest documented discovery or declassified revelation from the research brief.
7. Conflicting Evidence (5:35–6:35) — Purpose: Examine uncertainties, missing records, skepticism, and alternative interpretations fairly without claiming unproven theories as fact.
8. Conclusion (6:35–7:20) — Purpose: Summarize clearly what the historical record confirms and what remains genuinely unresolved.
9. Next Documentary Bridge (7:20–7:45) — Purpose: Close cleanly by pointing the viewer directly to a related historical mystery or declassified investigation on the channel (mention {{RELATED_VIDEO_TOPIC}}). Keep it under 25 seconds with zero begging for likes or subscriptions.

For every section (1 through 9), include:
- Key points & specific evidence to cover
- Target word count (totaling 950–1,100 words across all 9 sections)
- Primary Emotional Mood (e.g., Clandestine & Tense, Cold & Bureaucratic, Investigative & Urgent, Eerie & Unsettling, Revelatory, Somber & Reflective)

Here is the research brief:
{{STEP1_RESEARCH_BRIEF}}`;

export function buildStep2OutlinePrompt({
	step1ResearchBrief,
	relatedVideoTopic,
}: Step2OutlinePromptParams): string {
	const relatedTopic =
		relatedVideoTopic.trim() || "another declassified historical investigation";
	return STEP2_OUTLINE_TEMPLATE.replace(
		"{{RELATED_VIDEO_TOPIC}}",
		() => relatedTopic,
	).replace("{{STEP1_RESEARCH_BRIEF}}", () => step1ResearchBrief);
}
