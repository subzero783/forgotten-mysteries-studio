/**
 * Deterministically converts a tagged Step 3 documentary script into
 * clean, HeyGen-ready spoken narration text.
 *
 * Strips:
 * - Bracketed production/delivery tags: [SECTION ...], [Tone: ...], [SFX: ...], [Pause], [B-ROLL: ...], etc.
 * - Markdown headings (#, ##, ...) and horizontal rules (---, ***)
 * - Leading speaker labels (NARRATOR:, HOST:, VOICEOVER:, VO:)
 * - Markdown bold/italic wrappers (**text**, *text*, __text__, _text_)
 *
 * Preserves natural punctuation, paragraph breaks, and spoken flow.
 */
export function sanitizeScriptForHeyGen(rawScript: string): string {
	if (!rawScript) {
		return "";
	}

	const normalized = rawScript.replace(/\r\n?/g, "\n");
	const paragraphs: string[] = [];
	let currentParagraph: string[] = [];

	const flushParagraph = () => {
		if (currentParagraph.length > 0) {
			paragraphs.push(currentParagraph.join(" "));
			currentParagraph = [];
		}
	};

	for (const rawLine of normalized.split("\n")) {
		const trimmed = rawLine.trim();

		// Real blank lines, markdown headings, horizontal rules, and [SECTION ...] headers separate paragraphs
		if (
			trimmed === "" ||
			/^#{1,6}\s+/.test(trimmed) ||
			/^[-*_]{3,}$/.test(trimmed) ||
			/^\[SECTION\b[^\]]*\]$/i.test(trimmed)
		) {
			flushParagraph();
			continue;
		}

		let text = trimmed;

		// Remove all bracketed stage/audio/section cues like [SECTION 1: ...], [Tone: ...], [SFX: ...], [Pause]
		text = text.replace(/\[[^\]]*\]/g, " ");

		// Remove leading speaker labels (e.g. "NARRATOR:", "HOST:", "VO:")
		text = text.replace(/^(?:NARRATOR|HOST|VOICEOVER|VO)\s*:\s*/i, "");

		// Strip markdown emphasis wrappers while preserving inner words
		text = text
			.replace(/\*\*([^*]+)\*\*/g, "$1")
			.replace(/__([^_]+)__/g, "$1")
			.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,!?;:)])/g, "$1$2")
			.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?;:)])/g, "$1$2");

		// Collapse excess spaces and fix spacing before punctuation
		text = text
			.replace(/[ \t]+/g, " ")
			.replace(/\s+([.,!?;:])/g, "$1")
			.trim();

		// Cue-only lines (e.g. standalone [SFX: ...] or [Tone: ...]) are ignored without breaking the paragraph
		if (text.length > 0) {
			currentParagraph.push(text);
		}
	}

	flushParagraph();

	return paragraphs.join("\n\n").trim();
}
