export interface Step1ResearchPromptParams {
	topic: string;
	sourceText: string;
}

export const STEP1_RESEARCH_SYSTEM_PROMPT =
	'You are an investigative documentary researcher and historical fact-checker for the YouTube channel "Forgotten Mysteries."';

export const STEP1_RESEARCH_TEMPLATE = `Act as an investigative documentary researcher and historical fact-checker for the YouTube channel "Forgotten Mysteries," which investigates declassified programs, unexplained historical events, and controversial discoveries through archival evidence and documentary storytelling.

I am creating a short documentary (under 8 minutes) based on the provided source material about {{TOPIC}}.

Analyze the text below and compile a structured, strictly evidence-grounded research brief using these exact headings:
- One-Paragraph Summary: A concise, objective overview of the historical event or program and why it matters.
- Verified Archival & Historical Facts: Confirmed dates, locations, official program names, declassified documents, congressional findings, or documented events.
- Key Individuals & Institutions: The primary people, agencies, or organizations involved and their documented roles.
- Chronological Timeline: The 5 to 8 most critical dates and turning points.
- The Official Record vs. Disputed Claims: Clearly separate what is officially documented from what relies on witness allegations, unresolved anomalies, or alternative theories. Never label unverified claims as established fact.
- Strongest Documented Discovery: The single most compelling, verifiable piece of evidence, memo, financial record, or turning point in the text.
- Unresolved Questions & Gaps in the Record: What investigators still cannot confirm and why (e.g., destroyed files, conflicting testimony, missing records).
- Advertiser-Safety Flag: Note any graphic violence, disturbing abuse details, or sensitive themes in the source material that must be summarized clinically and non-graphically to stay advertiser-friendly.
- Historical Sources & Citations: List every book, archival collection, government report, date, or document referenced in the text so they can be cited in the YouTube description.
- Two Standalone Shorts Moments: Identify 2 specific, self-contained discoveries or twists from this material that could work as standalone 25–50 second YouTube Shorts.

Here is the source text to analyze:
{{SOURCE_TEXT}}`;

export function buildStep1ResearchPrompt({
	topic,
	sourceText,
}: Step1ResearchPromptParams): string {
	return STEP1_RESEARCH_TEMPLATE.replace("{{TOPIC}}", () => topic).replace(
		"{{SOURCE_TEXT}}",
		() => sourceText,
	);
}
