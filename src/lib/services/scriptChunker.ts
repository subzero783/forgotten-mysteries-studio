export const HEYGEN_SINGLE_SCENE_MAX_CHARS = 4500;
export const HEYGEN_STUDIO_CHUNK_MAX_CHARS = 4000;

function hardSplitSegment(segment: string, maxChars: number): string[] {
	const chunks: string[] = [];
	let remaining = segment.trim();

	while (remaining.length > maxChars) {
		// Prefer splitting on the last whitespace before maxChars when available
		const slice = remaining.slice(0, maxChars);
		const lastSpace = slice.lastIndexOf(" ");
		const splitAt = lastSpace > Math.floor(maxChars * 0.5) ? lastSpace : maxChars;

		const head = remaining.slice(0, splitAt).trim();
		if (head.length > 0) {
			chunks.push(head);
		}
		remaining = remaining.slice(splitAt).trim();
	}

	if (remaining.length > 0) {
		chunks.push(remaining);
	}
	return chunks;
}

function splitLongParagraph(paragraph: string, maxChars: number): string[] {
	const sentences = paragraph
		.split(/(?<=[.!?])\s+/)
		.map((s) => s.trim())
		.filter((s) => s.length > 0);

	if (sentences.length <= 1) {
		return hardSplitSegment(paragraph, maxChars);
	}

	const chunks: string[] = [];
	let current = "";

	for (const sentence of sentences) {
		if (sentence.length > maxChars) {
			if (current.length > 0) {
				chunks.push(current);
				current = "";
			}
			chunks.push(...hardSplitSegment(sentence, maxChars));
			continue;
		}

		if (current.length === 0) {
			current = sentence;
		} else if (current.length + 1 + sentence.length <= maxChars) {
			current = `${current} ${sentence}`;
		} else {
			chunks.push(current);
			current = sentence;
		}
	}

	if (current.length > 0) {
		chunks.push(current);
	}
	return chunks;
}

/**
 * Deterministically splits a narration script into non-empty chunks strictly <= maxChars.
 * Prefers paragraph boundaries (\n\n), falls back to sentence boundaries (. / ? / !),
 * and hard-splits only as a last resort.
 */
export function splitScriptIntoChunks(
	text: string,
	maxChars = HEYGEN_STUDIO_CHUNK_MAX_CHARS,
): string[] {
	const normalized = text.replace(/\r\n?/g, "\n").trim();
	if (!normalized) return [];

	const limit = Math.max(1, Math.floor(maxChars));
	if (normalized.length <= limit) {
		return [normalized];
	}

	const paragraphs = normalized
		.split(/\n{2,}/)
		.map((p) => p.trim())
		.filter((p) => p.length > 0);

	const chunks: string[] = [];
	let current = "";

	for (const paragraph of paragraphs) {
		if (paragraph.length > limit) {
			if (current.length > 0) {
				chunks.push(current);
				current = "";
			}
			chunks.push(...splitLongParagraph(paragraph, limit));
			continue;
		}

		if (current.length === 0) {
			current = paragraph;
		} else if (current.length + 2 + paragraph.length <= limit) {
			current = `${current}\n\n${paragraph}`;
		} else {
			chunks.push(current);
			current = paragraph;
		}
	}

	if (current.length > 0) {
		chunks.push(current);
	}

	return chunks;
}
