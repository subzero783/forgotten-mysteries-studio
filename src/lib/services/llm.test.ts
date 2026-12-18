import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	DEFAULT_GEMINI_MODEL,
	isTransientGeminiError,
	withRetry,
} from "./llm";

class MockApiError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

describe("withRetry (Gemini transient error handling)", () => {
	it("defaults primary model to gemini-3.8-flash", () => {
		assert.equal(DEFAULT_GEMINI_MODEL, "gemini-3.8-flash");
	});

	it("retries on 503 UNAVAILABLE with exponential backoff + jitter and succeeds when service recovers", async () => {
		const delays: number[] = [];
		const modelsCalled: string[] = [];
		let calls = 0;

		const result = await withRetry(
			async (model) => {
				modelsCalled.push(model);
				calls++;
				if (calls <= 2) {
					throw new MockApiError("503 UNAVAILABLE: model overloaded", 503);
				}
				return "recovered-ok";
			},
			{
				primaryModel: "gemini-3.8-flash",
				fallbackModel: "gemini-3.7-flash",
				sleep: async (ms) => {
					delays.push(ms);
				},
				random: () => 0.5, // deterministic 500ms jitter
			},
		);

		assert.equal(result, "recovered-ok");
		assert.equal(calls, 3);
		assert.deepEqual(modelsCalled, [
			"gemini-3.8-flash",
			"gemini-3.8-flash",
			"gemini-3.8-flash",
		]);
		assert.deepEqual(delays, [2500, 4500]);
	});

	it("immediately throws on non-retryable 400 and 404 errors without sleeping or retrying", async () => {
		for (const status of [400, 404]) {
			const delays: number[] = [];
			let calls = 0;

			await assert.rejects(
				() =>
					withRetry(
						async () => {
							calls++;
							throw new MockApiError(`HTTP ${status} client error`, status);
						},
						{
							primaryModel: "gemini-3.8-flash",
							fallbackModel: "gemini-3.7-flash",
							sleep: async (ms) => {
								delays.push(ms);
							},
						},
					),
				(err: unknown) => err instanceof MockApiError && err.status === status,
			);

			assert.equal(calls, 1, `Status ${status} must not be retried`);
			assert.deepEqual(delays, []);
			assert.equal(
				isTransientGeminiError(new MockApiError("bad", status)),
				false,
			);
		}
	});

	it("switches once to GEMINI_FALLBACK_MODEL after exhausting all 4 retries on 503 UNAVAILABLE", async () => {
		const delays: number[] = [];
		const modelsCalled: string[] = [];

		const result = await withRetry(
			async (model) => {
				modelsCalled.push(model);
				if (model === "gemini-3.8-flash") {
					throw new MockApiError(
						'{"error":{"code":503,"status":"UNAVAILABLE"}}',
						503,
					);
				}
				return `ok-from-${model}`;
			},
			{
				primaryModel: "gemini-3.8-flash",
				fallbackModel: "gemini-3.7-flash",
				sleep: async (ms) => {
					delays.push(ms);
				},
				random: () => 0, // zero jitter -> exact 2s, 4s, 8s, 16s
			},
		);

		assert.equal(result, "ok-from-gemini-3.7-flash");
		assert.deepEqual(delays, [2000, 4000, 8000, 16000]);
		assert.deepEqual(modelsCalled, [
			"gemini-3.8-flash",
			"gemini-3.8-flash",
			"gemini-3.8-flash",
			"gemini-3.8-flash",
			"gemini-3.8-flash",
			"gemini-3.7-flash",
		]);
	});

	it("retries 429 RESOURCE_EXHAUSTED up to 4 times and rethrows without falling back if still 429", async () => {
		const delays: number[] = [];
		const modelsCalled: string[] = [];

		await assert.rejects(
			() =>
				withRetry(
					async (model) => {
						modelsCalled.push(model);
						throw new MockApiError("429 RESOURCE_EXHAUSTED", 429);
					},
					{
						primaryModel: "gemini-3.8-flash",
						fallbackModel: "gemini-3.7-flash",
						sleep: async (ms) => {
							delays.push(ms);
						},
						random: () => 0.25, // 250ms jitter
					},
				),
			/429 RESOURCE_EXHAUSTED/,
		);

		assert.deepEqual(delays, [2250, 4250, 8250, 16250]);
		assert.equal(modelsCalled.length, 5);
		assert.ok(modelsCalled.every((m) => m === "gemini-3.8-flash"));
	});
});
