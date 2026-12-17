import type { Step5Chapter, Step5Metadata } from "@/lib/validation/pipeline";
import type { ITranscriptWord } from "@/models/Episode";

export interface AlignableBeat {
	beatIndex: number;
	sectionName: string;
	narratorText: string;
	startFrame: number;
	endFrame: number;
}

export interface AlignmentOutput<T extends AlignableBeat> {
	beats: T[];
	totalFrames: number;
	matchedWordRatio: number;
}

const CONTRACTION_EXPANSIONS: Record<string, string> = {
	"didn't": "did not",
	"don't": "do not",
	"doesn't": "does not",
	"can't": "cannot",
	"won't": "will not",
	"wouldn't": "would not",
	"couldn't": "could not",
	"shouldn't": "should not",
	"wasn't": "was not",
	"weren't": "were not",
	"isn't": "is not",
	"aren't": "are not",
	"haven't": "have not",
	"hasn't": "has not",
	"hadn't": "had not",
	"it's": "it is",
	"that's": "that is",
	"what's": "what is",
	"there's": "there is",
	"who's": "who is",
	"they're": "they are",
	"we're": "we are",
	"you're": "you are",
	"they've": "they have",
	"we've": "we have",
	"i've": "i have",
	"i'm": "i am",
};

const ONES = [
	"zero",
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
	"ten",
	"eleven",
	"twelve",
	"thirteen",
	"fourteen",
	"fifteen",
	"sixteen",
	"seventeen",
	"eighteen",
	"nineteen",
];

const TENS = [
	"",
	"",
	"twenty",
	"thirty",
	"forty",
	"fifty",
	"sixty",
	"seventy",
	"eighty",
	"ninety",
];

function numberUnder100ToWords(n: number): string[] {
	if (n < 20) return [ONES[n]];
	const ten = Math.floor(n / 10);
	const unit = n % 10;
	return unit === 0 ? [TENS[ten]] : [TENS[ten], ONES[unit]];
}

function numberToSpokenTokens(rawDigits: string): string[] {
	const n = Number.parseInt(rawDigits, 10);
	if (!Number.isFinite(n) || n < 0) return [rawDigits];

	// Common historical years (1100–2099): e.g. 1953 -> "nineteen fifty three"
	if (rawDigits.length === 4 && n >= 1100 && n <= 2099) {
		const century = Math.floor(n / 100);
		const rem = n % 100;
		if (century === 20 && rem < 10) {
			return rem === 0
				? ["two", "thousand"]
				: ["two", "thousand", ONES[rem]];
		}
		if (rem === 0) {
			return [...numberUnder100ToWords(century), "hundred"];
		}
		if (rem < 10) {
			return [...numberUnder100ToWords(century), "oh", ONES[rem]];
		}
		return [
			...numberUnder100ToWords(century),
			...numberUnder100ToWords(rem),
		];
	}

	if (n < 100) {
		return numberUnder100ToWords(n);
	}

	if (n < 1000) {
		const hundreds = Math.floor(n / 100);
		const rem = n % 100;
		return rem === 0
			? [ONES[hundreds], "hundred"]
			: [ONES[hundreds], "hundred", ...numberUnder100ToWords(rem)];
	}

	return [rawDigits];
}

/**
 * Normalizes a text string into comparable lowercase spoken tokens.
 * Expands contractions, percentage signs, and common numbers/years (e.g. "1953" -> ["nineteen", "fifty", "three"]).
 */
export function normalizeTextToTokens(input: string): string[] {
	let text = input
		.toLowerCase()
		.replace(/[’‘`]/g, "'")
		.replace(/(\d+)%/g, "$1 percent")
		.replace(/[-–—/]/g, " ");

	// Expand contractions before stripping apostrophes
	for (const [contraction, expansion] of Object.entries(
		CONTRACTION_EXPANSIONS,
	)) {
		const pattern = new RegExp(`\\b${contraction}\\b`, "g");
		text = text.replace(pattern, expansion);
	}

	// Strip remaining punctuation except alphanumerics and whitespace
	const rawTokens = text
		.replace(/[^a-z0-9\s]/g, " ")
		.split(/\s+/)
		.filter((t) => t.length > 0);

	const expanded: string[] = [];
	for (const token of rawTokens) {
		if (/^\d+$/.test(token)) {
			expanded.push(...numberToSpokenTokens(token));
		} else {
			expanded.push(token);
		}
	}

	return expanded;
}

function tokenSimilarityScore(a: string, b: string): number {
	if (a === b) return 4;

	// Prefix similarity for inflections (e.g., "record" vs "records", "archive" vs "archives")
	const minLen = Math.min(a.length, b.length);
	const maxLen = Math.max(a.length, b.length);
	if (minLen >= 4 && maxLen - minLen <= 2) {
		if (a.startsWith(b) || b.startsWith(a)) {
			return 2;
		}
	}

	// Edit distance 1 for words of length >= 4
	if (minLen >= 4 && Math.abs(a.length - b.length) <= 1) {
		let diffs = 0;
		let i = 0;
		let j = 0;
		while (i < a.length && j < b.length) {
			if (a[i] === b[j]) {
				i++;
				j++;
			} else {
				diffs++;
				if (diffs > 1) return -2;
				if (a.length > b.length) i++;
				else if (b.length > a.length) j++;
				else {
					i++;
					j++;
				}
			}
		}
		if (diffs + (a.length - i) + (b.length - j) <= 1) {
			return 2;
		}
	}

	return -2;
}

/**
 * Banded global monotonic sequence alignment (Needleman-Wunsch) between
 * script tokens (length n) and transcript tokens (length m).
 * Returns an array of length n where result[i] is the matched transcript token index, or -1 if unmatched.
 */
function alignTokenSequences(
	scriptTokens: string[],
	transcriptTokens: string[],
): Int32Array {
	const n = scriptTokens.length;
	const m = transcriptTokens.length;
	const result = new Int32Array(n).fill(-1);

	if (n === 0 || m === 0) {
		return result;
	}

	const GAP_PENALTY = -1;
	const NEG_INF = -1_000_000_000;

	// Generous diagonal band to handle transcript insertions/deletions while staying O(n * band)
	const halfBand = Math.min(
		Math.max(m, n),
		Math.max(80, Math.abs(n - m) + 80),
	);
	const rowWidth = halfBand * 2 + 1;

	// Direction codes: 1 = diag (match/mismatch), 2 = up (skip script token), 3 = left (skip transcript token)
	const trace = new Uint8Array((n + 1) * rowWidth);
	let prev = new Int32Array(rowWidth).fill(NEG_INF);
	let curr = new Int32Array(rowWidth).fill(NEG_INF);

	const centerForRow = (i: number): number =>
		n === 0 ? 0 : Math.round((i * m) / n);

	// Initialize row 0 (i = 0)
	const c0 = centerForRow(0);
	for (let k = 0; k < rowWidth; k++) {
		const j = c0 - halfBand + k;
		if (j >= 0 && j <= m) {
			prev[k] = j * GAP_PENALTY;
			if (j > 0) {
				trace[k] = 3;
			}
		}
	}

	for (let i = 1; i <= n; i++) {
		curr.fill(NEG_INF);
		const prevCenter = centerForRow(i - 1);
		const currCenter = centerForRow(i);
		const rowOffset = i * rowWidth;
		const sTok = scriptTokens[i - 1];

		for (let k = 0; k < rowWidth; k++) {
			const j = currCenter - halfBand + k;
			if (j < 0 || j > m) continue;

			let best = NEG_INF;
			let dir = 0;

			// Up: (i - 1, j)
			const prevKUp = j - (prevCenter - halfBand);
			if (prevKUp >= 0 && prevKUp < rowWidth && prev[prevKUp] > NEG_INF) {
				const cand = prev[prevKUp] + GAP_PENALTY;
				if (cand > best) {
					best = cand;
					dir = 2;
				}
			}

			// Diag: (i - 1, j - 1)
			if (j > 0) {
				const prevKDiag = j - 1 - (prevCenter - halfBand);
				if (
					prevKDiag >= 0 &&
					prevKDiag < rowWidth &&
					prev[prevKDiag] > NEG_INF
				) {
					const score = tokenSimilarityScore(sTok, transcriptTokens[j - 1]);
					const cand = prev[prevKDiag] + score;
					if (cand > best) {
						best = cand;
						dir = 1;
					}
				}
			}

			// Left: (i, j - 1)
			if (j > 0 && k > 0 && curr[k - 1] > NEG_INF) {
				const cand = curr[k - 1] + GAP_PENALTY;
				if (cand > best) {
					best = cand;
					dir = 3;
				}
			}

			curr[k] = best;
			trace[rowOffset + k] = dir;
		}

		const swap = prev;
		prev = curr;
		curr = swap;
	}

	// Backtrack from (n, m)
	let i = n;
	let j = m;
	while (i > 0 || j > 0) {
		const c = centerForRow(i);
		const k = j - (c - halfBand);
		if (k < 0 || k >= rowWidth) {
			break;
		}
		const dir = trace[i * rowWidth + k];
		if (dir === 1 && i > 0 && j > 0) {
			// Record match when similarity was positive
			if (tokenSimilarityScore(scriptTokens[i - 1], transcriptTokens[j - 1]) > 0) {
				result[i - 1] = j - 1;
			}
			i--;
			j--;
		} else if (dir === 2 && i > 0) {
			i--;
		} else if (dir === 3 && j > 0) {
			j--;
		} else {
			if (i > 0) i--;
			else if (j > 0) j--;
			else break;
		}
	}

	return result;
}

/**
 * Aligns Step 4 visual beats to Deepgram word-level millisecond timestamps at exact fps (default 30fps).
 *
 * Strict invariants guaranteed:
 * - beats[0].startFrame === 0
 * - beats[i].endFrame === beats[i + 1].startFrame (zero gaps, zero overlaps)
 * - beats[beats.length - 1].endFrame === totalFrames
 * - Every beat has duration >= 15 frames (0.5s) whenever totalFrames >= beats.length * 15
 */
export function alignBeatsToTranscript<T extends AlignableBeat>(
	beats: T[],
	words: ITranscriptWord[],
	durationSeconds: number,
	fps = 30,
): AlignmentOutput<T> {
	if (beats.length === 0) {
		return { beats: [], totalFrames: 0, matchedWordRatio: 0 };
	}

	const lastWordEndSec =
		words.length > 0 ? words[words.length - 1].endMs / 1000 : 0;
	const effectiveDurationSec = Math.max(
		Number.isFinite(durationSeconds) && durationSeconds > 0
			? durationSeconds
			: 0,
		lastWordEndSec,
		0.5,
	);
	const totalDurationMs = effectiveDurationSec * 1000;
	const totalFrames = Math.max(
		beats.length,
		Math.ceil(effectiveDurationSec * fps),
	);
	const minBeatFrames = totalFrames >= beats.length * 15 ? 15 : 1;

	// Build normalized transcript token list with reverse pointer to words[]
	const transcriptTokens: string[] = [];
	const tokenToWordIdx: number[] = [];
	for (let wIdx = 0; wIdx < words.length; wIdx++) {
		const norm = normalizeTextToTokens(words[wIdx].word);
		for (const tok of norm) {
			transcriptTokens.push(tok);
			tokenToWordIdx.push(wIdx);
		}
	}

	// Build flat normalized script tokens and track each beat's token span
	const scriptTokens: string[] = [];
	const beatSpans: Array<{ start: number; end: number; charWeight: number }> = [];
	for (const beat of beats) {
		const start = scriptTokens.length;
		const norm = normalizeTextToTokens(beat.narratorText);
		for (const tok of norm) {
			scriptTokens.push(tok);
		}
		beatSpans.push({
			start,
			end: scriptTokens.length,
			charWeight: Math.max(1, beat.narratorText.trim().length),
		});
	}

	const tokenMatches = alignTokenSequences(scriptTokens, transcriptTokens);
	let matchedCount = 0;
	for (let k = 0; k < tokenMatches.length; k++) {
		if (tokenMatches[k] >= 0) matchedCount++;
	}
	const matchedWordRatio =
		scriptTokens.length > 0 ? matchedCount / scriptTokens.length : 0;

	// Determine raw [startMs, endMs] anchor for each beat
	const beatRanges: Array<{ startMs: number | null; endMs: number | null }> =
		beatSpans.map((span) => {
			let firstWordIdx: number | null = null;
			let lastWordIdx: number | null = null;

			for (let k = span.start; k < span.end; k++) {
				const tIdx = tokenMatches[k];
				if (tIdx >= 0) {
					const wIdx = tokenToWordIdx[tIdx];
					if (firstWordIdx === null) firstWordIdx = wIdx;
					lastWordIdx = wIdx;
				}
			}

			return {
				startMs: firstWordIdx !== null ? words[firstWordIdx].startMs : null,
				endMs: lastWordIdx !== null ? words[lastWordIdx].endMs : null,
			};
		});

	// Compute cut boundaries in ms between beat (i - 1) and beat i for i = 1..N-1
	const n = beats.length;
	const boundaryMs: Array<number | null> = new Array(n + 1).fill(null);
	boundaryMs[0] = 0;
	boundaryMs[n] = totalDurationMs;

	for (let i = 1; i < n; i++) {
		const prevEnd = beatRanges[i - 1].endMs;
		const nextStart = beatRanges[i].startMs;

		if (prevEnd !== null && nextStart !== null) {
			// Cut cleanly in the silence midpoint between consecutive beats
			boundaryMs[i] =
				nextStart >= prevEnd ? (prevEnd + nextStart) / 2 : prevEnd;
		} else if (prevEnd !== null) {
			boundaryMs[i] = prevEnd;
		} else if (nextStart !== null) {
			boundaryMs[i] = nextStart;
		}
	}

	// Interpolate any missing boundaries proportionally by character weight between nearest known anchors
	let leftAnchor = 0;
	while (leftAnchor < n) {
		let rightAnchor = leftAnchor + 1;
		while (rightAnchor < n && boundaryMs[rightAnchor] === null) {
			rightAnchor++;
		}

		if (rightAnchor - leftAnchor > 1) {
			const startTime = boundaryMs[leftAnchor] ?? 0;
			const endTime = boundaryMs[rightAnchor] ?? totalDurationMs;
			const spanMs = Math.max(0, endTime - startTime);

			let totalWeight = 0;
			for (let idx = leftAnchor; idx < rightAnchor; idx++) {
				totalWeight += beatSpans[idx].charWeight;
			}

			let accWeight = 0;
			for (let idx = leftAnchor + 1; idx < rightAnchor; idx++) {
				accWeight += beatSpans[idx - 1].charWeight;
				boundaryMs[idx] =
					startTime + (spanMs * accWeight) / Math.max(1, totalWeight);
			}
		}

		leftAnchor = rightAnchor;
	}

	// Convert boundaries to integer frames and strictly enforce monotonicity + minimum beat floor
	const boundaries = new Int32Array(n + 1);
	boundaries[0] = 0;
	boundaries[n] = totalFrames;

	for (let i = 1; i < n; i++) {
		const ms = boundaryMs[i] ?? (totalDurationMs * i) / n;
		boundaries[i] = Math.round((ms / 1000) * fps);
	}

	// Forward pass: guarantee at least minBeatFrames per beat from the start
	for (let i = 1; i < n; i++) {
		const minAllowed = boundaries[i - 1] + minBeatFrames;
		if (boundaries[i] < minAllowed) {
			boundaries[i] = minAllowed;
		}
	}

	// Backward pass: guarantee at least minBeatFrames per beat from the end so totalFrames is exact
	for (let i = n - 1; i >= 1; i--) {
		const maxAllowed = boundaries[i + 1] - minBeatFrames;
		if (boundaries[i] > maxAllowed) {
			boundaries[i] = maxAllowed;
		}
	}

	const alignedBeats = beats.map((beat, idx) => ({
		...beat,
		startFrame: boundaries[idx],
		endFrame: boundaries[idx + 1],
	}));

	return {
		beats: alignedBeats,
		totalFrames,
		matchedWordRatio,
	};
}

/**
 * Formats a frame number at given fps as MM:SS (or H:MM:SS if >= 1 hour).
 */
export function formatFrameAsTimestamp(frame: number, fps = 30): string {
	const totalSeconds = Math.max(0, Math.floor(frame / fps));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	const mm = String(minutes).padStart(2, "0");
	const ss = String(seconds).padStart(2, "0");
	if (hours > 0) {
		return `${hours}:${mm}:${ss}`;
	}
	return `${mm}:${ss}`;
}

const CHAPTER_LINE_REGEX =
	/^\s*(?:[-*•]\s*)?(?:\d{1,2}:)?\d{1,2}:\d{2}\s+(?:[-–—|:]\s*)?.+$/;

/**
 * Computes exact MM:SS start times for each unique sectionName from aligned beats,
 * updating `step5Metadata.chapters` AND replacing the estimated chapter block in `step5Metadata.description`.
 */
export function syncChaptersFromBeats(
	beats: ReadonlyArray<Pick<AlignableBeat, "sectionName" | "startFrame">>,
	step5Metadata: Step5Metadata | null,
	fps = 30,
): Step5Metadata | null {
	if (!step5Metadata || beats.length === 0) {
		return step5Metadata;
	}

	const seenSections = new Set<string>();
	const syncedChapters: Step5Chapter[] = [];

	for (const beat of beats) {
		const label = beat.sectionName.trim();
		const key = label.toLowerCase();
		if (!label || seenSections.has(key)) continue;
		seenSections.add(key);

		const timestamp =
			syncedChapters.length === 0
				? "00:00"
				: formatFrameAsTimestamp(beat.startFrame, fps);

		syncedChapters.push({ timestamp, label });
	}

	if (syncedChapters.length === 0) {
		return step5Metadata;
	}

	const formattedChapterLines = syncedChapters.map(
		(ch) => `${ch.timestamp} ${ch.label}`,
	);

	const normalizedDescription = step5Metadata.description.replace(
		/\r\n?/g,
		"\n",
	);
	const lines = normalizedDescription.split("\n");

	// Find the first contiguous block of timestamped chapter lines
	let blockStart = -1;
	let blockEnd = -1;
	for (let i = 0; i < lines.length; i++) {
		if (CHAPTER_LINE_REGEX.test(lines[i])) {
			if (blockStart === -1) blockStart = i;
			blockEnd = i;
		} else if (blockStart !== -1 && lines[i].trim() !== "") {
			break;
		}
	}

	let updatedDescription: string;
	if (blockStart !== -1 && blockEnd >= blockStart) {
		const before = lines.slice(0, blockStart);
		const afterLines = lines.slice(blockEnd + 1);
		updatedDescription = [
			...before,
			...formattedChapterLines,
			...afterLines,
		].join("\n");
	} else {
		updatedDescription = `${normalizedDescription.trimEnd()}\n\nChapters:\n${formattedChapterLines.join("\n")}`;
	}

	return {
		...step5Metadata,
		chapters: syncedChapters,
		description: updatedDescription,
	};
}
