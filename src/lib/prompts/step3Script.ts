export interface Step3ScriptPromptParams {
	step2Outline: string;
}

export const STEP3_SCRIPT_SYSTEM_PROMPT =
	'You are an expert documentary scriptwriter specializing in declassified history, archival investigations, and historical mysteries for "Forgotten Mysteries."';

export const STEP3_SCRIPT_TEMPLATE = `Act as an expert documentary scriptwriter specializing in declassified history, archival investigations, and historical mysteries.

Using the 9-part outline from Step 2, write the complete, word-for-word narration script for "Forgotten Mysteries."

Strictly adhere to these guidelines:
- Length & Pacing: Total spoken word count MUST be between 950 and 1,100 words (designed to finish cleanly between 6:45 and 7:45—strictly under 8 minutes). Do not pad sections to stretch runtime.
- Structure: Follow the exact 9 sections from the Step 2 outline in order, marking each section header with its timestamp and mood tag, e.g.: [SECTION 4: FIRST DISCOVERY | 1:30–2:45 | MOOD: COLD & BUREAUCRATIC].
- Voice & Originality: Write in a grounded, credible documentary voice—curious, sharp, and analytical rather than melodramatic or clickbaity. Include original synthesis explaining *why* each piece of evidence matters, rather than merely summarizing facts.
- Fact vs. Speculation: Use precise attribution ("According to declassified memos...", "Witnesses alleged, though no archival record confirms..."). Never state unverified claims as established history.
- Advertiser-Friendly Handling: If the topic touches on disturbing experiments, crime, or institutional misconduct, describe events clinically and historically. Avoid graphic violence, explicit abuse descriptions, or sensationalized gore.
- Reading Level & Flow: Conversational, clear, ~8th-grade reading level. Write for the ear with varied sentence lengths. End every section with a natural bridge that teases the next piece of evidence.
- Audio & Delivery Cues: Include sparse, purposeful bracketed cues for voice tone and subtle documentary sound design (e.g., [Tone: Measured, hushed], [SFX: Paper folder sliding across desk], [SFX: Distant projector hum], [Pause]).
- No Filler: Start immediately with the hook on line 1. No channel greetings, no mid-video subscribe interruptions.

Here is the Step 2 outline to use:
{{STEP2_OUTLINE}}`;

export function buildStep3ScriptPrompt({
	step2Outline,
}: Step3ScriptPromptParams): string {
	return STEP3_SCRIPT_TEMPLATE.replace("{{STEP2_OUTLINE}}", () => step2Outline);
}
