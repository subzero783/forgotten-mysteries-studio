import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeScriptForHeyGen } from "./scriptSanitizer";

describe("sanitizeScriptForHeyGen", () => {
	it("strips SECTION, Tone, SFX, Pause, and B-ROLL tags while preserving narration", () => {
		const rawScript = `
# Forgotten Mysteries — Episode 1

[SECTION 1: OPENING HOOK | 0:00–0:20 | MOOD: CLANDESTINE & TENSE]
[Tone: Measured, hushed]
In April 1953, a single memorandum crossed a desk in Washington. [SFX: Paper folder sliding across desk]
Nobody outside a locked vault knew what the **three-letter code** actually funded. [Pause]

[SECTION 2: CENTRAL QUESTION | 0:20–0:40 | MOOD: INVESTIGATIVE & URGENT]
NARRATOR: Why did the agency destroy ninety percent of the records twenty years later? [B-ROLL: Shredder]
[SFX: Distant projector hum]
That question leads straight into a forgotten warehouse in Maryland.
`;

		const cleaned = sanitizeScriptForHeyGen(rawScript);

		assert.equal(
			cleaned,
			[
				"In April 1953, a single memorandum crossed a desk in Washington. Nobody outside a locked vault knew what the three-letter code actually funded.",
				"Why did the agency destroy ninety percent of the records twenty years later? That question leads straight into a forgotten warehouse in Maryland.",
			].join("\n\n"),
		);
	});

	it("preserves natural punctuation, contractions, and paragraph breaks", () => {
		const rawScript = `
[Tone: Cold & Bureaucratic]
According to declassified memos, they didn't keep a master ledger [SFX: Typewriter clack] , nor did they log every transfer.

---

HOST: What's left is *fragmentary*, yet remarkably consistent — dates, flight logs, and bank vouchers.
`;

		const cleaned = sanitizeScriptForHeyGen(rawScript);

		assert.equal(
			cleaned,
			[
				"According to declassified memos, they didn't keep a master ledger, nor did they log every transfer.",
				"What's left is fragmentary, yet remarkably consistent — dates, flight logs, and bank vouchers.",
			].join("\n\n"),
		);
	});

	it("returns empty string for empty or tag-only input", () => {
		assert.equal(sanitizeScriptForHeyGen(""), "");
		assert.equal(
			sanitizeScriptForHeyGen("[SECTION 1: HOOK]\n[SFX: Wind]\n[Pause]"),
			"",
		);
	});
});
