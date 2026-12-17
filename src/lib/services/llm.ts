import { GoogleGenAI } from "@google/genai";
import type { ZodError, ZodType } from "zod";

export interface GenerateTextOptions {
	systemPrompt?: string;
	userPrompt: string;
	temperature?: number;
}

export interface GenerateStructuredJsonOptions<T> {
	systemPrompt?: string;
	userPrompt: string;
	schema: ZodType<T>;
	temperature?: number;
	maxRetries?: number;
}

export interface LLMProvider {
	readonly name: string;
	generateText(options: GenerateTextOptions): Promise<string>;
	generateJsonRaw(options: GenerateTextOptions): Promise<string>;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

class GeminiLLMProvider implements LLMProvider {
	readonly name = "gemini";

	private getClient(): { ai: GoogleGenAI; model: string } {
		const apiKey = process.env.GEMINI_API_KEY?.trim();
		if (!apiKey) {
			throw new Error(
				"GEMINI_API_KEY is not set. Add it to .env.local (see .env.example).",
			);
		}
		const model =
			process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
		return {
			ai: new GoogleGenAI({ apiKey }),
			model,
		};
	}

	async generateText(options: GenerateTextOptions): Promise<string> {
		const { ai, model } = this.getClient();
		const response = await ai.models.generateContent({
			model,
			contents: options.userPrompt,
			config: {
				systemInstruction: options.systemPrompt,
				temperature: options.temperature ?? 0.6,
			},
		});

		const text = response.text?.trim();
		if (!text) {
			throw new Error("Gemini returned an empty text response.");
		}
		return text;
	}

	async generateJsonRaw(options: GenerateTextOptions): Promise<string> {
		const { ai, model } = this.getClient();
		const response = await ai.models.generateContent({
			model,
			contents: options.userPrompt,
			config: {
				systemInstruction: options.systemPrompt,
				temperature: options.temperature ?? 0.3,
				responseMimeType: "application/json",
			},
		});

		const text = response.text?.trim();
		if (!text) {
			throw new Error("Gemini returned an empty JSON response.");
		}
		return text;
	}
}

let activeProvider: LLMProvider = new GeminiLLMProvider();

export function getLLMProvider(): LLMProvider {
	return activeProvider;
}

export function setLLMProvider(provider: LLMProvider): void {
	activeProvider = provider;
}

/**
 * Strips accidental markdown code fences (```json ... ```) from an LLM JSON response.
 */
export function stripMarkdownCodeFences(raw: string): string {
	const trimmed = raw.trim();
	const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	if (fencedMatch) {
		return fencedMatch[1].trim();
	}
	return trimmed;
}

function formatZodIssues(error: ZodError): string {
	return error.issues
		.map((issue) => {
			const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
			return `- ${path}: ${issue.message}`;
		})
		.join("\n");
}

export async function generateText(
	options: GenerateTextOptions,
): Promise<string> {
	return getLLMProvider().generateText(options);
}

/**
 * Requests strict JSON from the active LLMProvider, validates against the provided Zod schema,
 * and retries up to `maxRetries` times by feeding exact parse/Zod errors back to the model.
 */
export async function generateStructuredJson<T>(
	options: GenerateStructuredJsonOptions<T>,
): Promise<T> {
	const {
		systemPrompt,
		userPrompt,
		schema,
		temperature = 0.3,
		maxRetries = 3,
	} = options;

	const provider = getLLMProvider();
	let currentPrompt = userPrompt;
	let lastErrorMessage = "Unknown structured output validation failure";

	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		const rawOutput = await provider.generateJsonRaw({
			systemPrompt,
			userPrompt: currentPrompt,
			temperature,
		});

		const cleaned = stripMarkdownCodeFences(rawOutput);

		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(cleaned);
		} catch (parseError) {
			const syntaxMsg =
				parseError instanceof Error
					? parseError.message
					: "Invalid JSON syntax";
			lastErrorMessage = `JSON parse error (attempt ${attempt + 1}): ${syntaxMsg}`;

			if (attempt < maxRetries) {
				currentPrompt = `${userPrompt}\n\nIMPORTANT CORRECTION (Retry ${attempt + 1}/${maxRetries}): Your previous response was NOT valid JSON.\nParse error: ${syntaxMsg}\nReturn ONLY valid, syntactically correct JSON with no markdown fences or extra commentary.`;
				continue;
			}
			break;
		}

		const validation = schema.safeParse(parsedJson);
		if (validation.success) {
			return validation.data;
		}

		const formattedIssues = formatZodIssues(validation.error);
		lastErrorMessage = `Zod validation failed (attempt ${attempt + 1}):\n${formattedIssues}`;

		if (attempt < maxRetries) {
			currentPrompt = `${userPrompt}\n\nIMPORTANT CORRECTION (Retry ${attempt + 1}/${maxRetries}): Your previous JSON failed strict schema validation. Fix ALL of the following validation errors and return ONLY the corrected, complete JSON:\n${formattedIssues}`;
		}
	}

	throw new Error(
		`Structured JSON generation failed after ${maxRetries + 1} attempts. Last error:\n${lastErrorMessage}`,
	);
}
