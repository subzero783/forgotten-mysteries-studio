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

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404]);
const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

export interface WithRetryOptions {
	primaryModel: string;
	fallbackModel?: string | null;
	maxRetries?: number;
	baseDelayMs?: number;
	maxJitterMs?: number;
	sleep?: (ms: number) => Promise<void>;
	random?: () => number;
}

function defaultSleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusFromRecord(obj: unknown): number | null {
	if (typeof obj !== "object" || obj === null) return null;
	const rec = obj as Record<string, unknown>;

	for (const key of ["status", "statusCode", "code"]) {
		const val = rec[key];
		if (typeof val === "number" && Number.isInteger(val)) {
			return val;
		}
	}

	if (rec.error) {
		const nested = extractStatusFromRecord(rec.error);
		if (nested !== null) return nested;
	}
	if (rec.cause) {
		const nested = extractStatusFromRecord(rec.cause);
		if (nested !== null) return nested;
	}
	return null;
}

export function extractErrorStatusCode(error: unknown): number | null {
	const direct = extractStatusFromRecord(error);
	if (direct !== null) return direct;

	const message =
		error instanceof Error
			? error.message
			: typeof error === "string"
				? error
				: "";

	const match = message.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
	return match ? Number.parseInt(match[1], 10) : null;
}

function getErrorText(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;
	try {
		return JSON.stringify(error);
	} catch {
		return String(error);
	}
}

/**
 * Returns true only for transient Gemini API failures (408, 429, 500, 502, 503, 504,
 * UNAVAILABLE, RESOURCE_EXHAUSTED). Always returns false for 400, 401, 403, 404.
 */
export function isTransientGeminiError(error: unknown): boolean {
	const status = extractErrorStatusCode(error);
	if (status !== null && NON_RETRYABLE_STATUS_CODES.has(status)) {
		return false;
	}
	if (status !== null && TRANSIENT_STATUS_CODES.has(status)) {
		return true;
	}

	const text = getErrorText(error).toUpperCase();
	return text.includes("UNAVAILABLE") || text.includes("RESOURCE_EXHAUSTED");
}

export function isUnavailableGeminiError(error: unknown): boolean {
	if (extractErrorStatusCode(error) === 503) {
		return true;
	}
	return getErrorText(error).toUpperCase().includes("UNAVAILABLE");
}

/**
 * Wraps a Gemini API call with exponential backoff + jitter on transient errors
 * (2s -> 4s -> 8s -> 16s + 0-1000ms jitter, up to 4 retries) and optional single
 * fallback-model retry when all primary retries fail with 503/UNAVAILABLE.
 */
export async function withRetry<T>(
	fn: (model: string) => Promise<T>,
	options: WithRetryOptions,
): Promise<T> {
	const {
		primaryModel,
		fallbackModel = null,
		maxRetries = 4,
		baseDelayMs = 2000,
		maxJitterMs = 1000,
		sleep = defaultSleep,
		random = Math.random,
	} = options;

	let lastError: unknown;

	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		try {
			return await fn(primaryModel);
		} catch (error) {
			lastError = error;

			if (!isTransientGeminiError(error)) {
				throw error;
			}

			if (attempt < maxRetries) {
				const jitter = Math.floor(random() * maxJitterMs);
				const delayMs = baseDelayMs * 2 ** attempt + jitter;
				console.warn(
					`[LLM] Transient error on model "${primaryModel}" (attempt ${attempt + 1}/${maxRetries + 1}): ${getErrorText(error).slice(0, 200)}. Retrying in ${delayMs}ms...`,
				);
				await sleep(delayMs);
			}
		}
	}

	const normalizedFallback = fallbackModel?.trim() || null;
	if (
		normalizedFallback &&
		normalizedFallback !== primaryModel &&
		isUnavailableGeminiError(lastError)
	) {
		console.warn(
			`[LLM] Primary model "${primaryModel}" remained 503/UNAVAILABLE after ${maxRetries + 1} attempts. Falling back once to "${normalizedFallback}".`,
		);
		return fn(normalizedFallback);
	}

	throw lastError;
}

class GeminiLLMProvider implements LLMProvider {
	readonly name = "gemini";

	private getClient(): {
		ai: GoogleGenAI;
		primaryModel: string;
		fallbackModel: string | null;
	} {
		const apiKey = process.env.GEMINI_API_KEY?.trim();
		if (!apiKey) {
			throw new Error(
				"GEMINI_API_KEY is not set. Add it to .env.local (see .env.example).",
			);
		}
		const primaryModel =
			process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
		const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || null;
		return {
			ai: new GoogleGenAI({ apiKey }),
			primaryModel,
			fallbackModel,
		};
	}

	async generateText(options: GenerateTextOptions): Promise<string> {
		const { ai, primaryModel, fallbackModel } = this.getClient();
		const response = await withRetry(
			(model) =>
				ai.models.generateContent({
					model,
					contents: options.userPrompt,
					config: {
						systemInstruction: options.systemPrompt,
						temperature: options.temperature ?? 0.6,
					},
				}),
			{ primaryModel, fallbackModel },
		);

		const text = response.text?.trim();
		if (!text) {
			throw new Error("Gemini returned an empty text response.");
		}
		return text;
	}

	async generateJsonRaw(options: GenerateTextOptions): Promise<string> {
		const { ai, primaryModel, fallbackModel } = this.getClient();
		const response = await withRetry(
			(model) =>
				ai.models.generateContent({
					model,
					contents: options.userPrompt,
					config: {
						systemInstruction: options.systemPrompt,
						temperature: options.temperature ?? 0.3,
						responseMimeType: "application/json",
					},
				}),
			{ primaryModel, fallbackModel },
		);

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
