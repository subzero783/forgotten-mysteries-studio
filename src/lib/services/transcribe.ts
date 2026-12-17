import { DeepgramClient } from "@deepgram/sdk";
import type { ITranscriptWord } from "@/models/Episode";

export interface TranscriptionResult {
	provider: "deepgram";
	fullText: string;
	words: ITranscriptWord[];
	durationSeconds: number;
}

function getDeepgramApiKey(): string {
	const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
	if (!apiKey) {
		throw new Error(
			"DEEPGRAM_API_KEY is not set. Add it to .env.local (see .env.example).",
		);
	}
	return apiKey;
}

/**
 * Transcribes a remote media URL (such as a HeyGen MP4 stored in Vercel Blob)
 * using Deepgram Nova-3 via @deepgram/sdk v5 URL transcription.
 */
export async function transcribeMediaUrl(
	mediaUrl: string,
): Promise<TranscriptionResult> {
	const apiKey = getDeepgramApiKey();
	const client = new DeepgramClient({ apiKey });

	const response = await client.listen.v1.media.transcribeUrl({
		url: mediaUrl,
		model: "nova-3",
		punctuate: true,
		smart_format: true,
	});

	if (!("results" in response) || !response.results) {
		throw new Error(
			"Deepgram returned an asynchronous acceptance response instead of synchronous transcription results.",
		);
	}

	const channel = response.results.channels?.[0];
	const alternative = channel?.alternatives?.[0];
	if (!alternative) {
		throw new Error(
			"Deepgram transcription succeeded but returned no channel alternatives.",
		);
	}

	const rawWords = alternative.words ?? [];
	const words: ITranscriptWord[] = [];

	for (const w of rawWords) {
		const wordRecord = w as {
			word?: string;
			punctuated_word?: string;
			start?: number;
			end?: number;
		};
		const token = (wordRecord.punctuated_word || wordRecord.word || "").trim();
		if (!token) continue;
		const startMs = Math.max(0, Math.round((wordRecord.start ?? 0) * 1000));
		const endMs = Math.max(
			startMs,
			Math.round((wordRecord.end ?? 0) * 1000),
		);
		words.push({
			word: token,
			startMs,
			endMs,
		});
	}

	const metadataDuration =
		typeof response.metadata?.duration === "number" &&
		Number.isFinite(response.metadata.duration) &&
		response.metadata.duration > 0
			? response.metadata.duration
			: null;

	const lastWordEndSeconds =
		words.length > 0 ? words[words.length - 1].endMs / 1000 : 0;

	const durationSeconds = metadataDuration ?? lastWordEndSeconds;
	if (durationSeconds <= 0) {
		throw new Error(
			"Deepgram transcription returned zero duration and no word timestamps.",
		);
	}

	return {
		provider: "deepgram",
		fullText: (alternative.transcript ?? "").trim(),
		words,
		durationSeconds,
	};
}
