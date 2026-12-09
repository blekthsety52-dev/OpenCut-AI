import type { TranscriptionSegment, CaptionChunk } from "@/types/transcription";
import type { TranscriptionSegment as TranscriptSegment } from "@/types/ai";
import {
	DEFAULT_WORDS_PER_CAPTION,
	MIN_CAPTION_DURATION_SECONDS,
} from "@/constants/transcription-constants";

export function buildCaptionChunks({
	segments,
	wordsPerChunk = DEFAULT_WORDS_PER_CAPTION,
	minDuration = MIN_CAPTION_DURATION_SECONDS,
}: {
	segments: TranscriptionSegment[];
	wordsPerChunk?: number;
	minDuration?: number;
}): CaptionChunk[] {
	const captions: CaptionChunk[] = [];
	let globalEndTime = 0;

	for (const segment of segments) {
		const words = segment.text.trim().split(/\s+/);
		if (words.length === 0 || (words.length === 1 && words[0] === "")) continue;

		const segmentDuration = segment.end - segment.start;
		const wordsPerSecond = words.length / segmentDuration;

		const chunks: string[] = [];
		for (let i = 0; i < words.length; i += wordsPerChunk) {
			chunks.push(words.slice(i, i + wordsPerChunk).join(" "));
		}

		let chunkStartTime = segment.start;
		for (const chunk of chunks) {
			const chunkWords = chunk.split(/\s+/).length;
			const chunkDuration = Math.max(minDuration, chunkWords / wordsPerSecond);
			const adjustedStartTime = Math.max(chunkStartTime, globalEndTime);

			captions.push({
				text: chunk,
				startTime: adjustedStartTime,
				duration: chunkDuration,
			});

			globalEndTime = adjustedStartTime + chunkDuration;
			chunkStartTime += chunkDuration;
		}
	}

	return captions;
}

export interface TimedCaptionWord {
	word: string;
	/** Absolute timeline time */
	start: number;
	end: number;
}

export interface TimedCaptionChunk {
	text: string;
	start: number;
	end: number;
	words: TimedCaptionWord[];
}

/**
 * Split transcript segments into caption-sized chunks using real word
 * timings. A chunk closes when adding the next word would exceed
 * `maxChars` or `maxDuration`. Segments without word timings fall back to
 * even time distribution across words.
 */
export function buildTimedCaptionChunks({
	segments,
	maxDuration = 3.5,
	maxChars = 42,
}: {
	segments: TranscriptSegment[];
	maxDuration?: number;
	maxChars?: number;
}): TimedCaptionChunk[] {
	const chunks: TimedCaptionChunk[] = [];

	for (const segment of segments) {
		const duration = Math.max(segment.end - segment.start, 0.1);

		// Normalize to absolute word timings; distribute evenly when the
		// backend didn't return word-level detail.
		const words: TimedCaptionWord[] =
			segment.words.length > 0
				? segment.words.map((w) => ({
						word: w.word,
						start: w.start,
						end: w.end,
					}))
				: segment.text
						.trim()
						.split(/\s+/)
						.filter(Boolean)
						.map((word, index, arr) => ({
							word,
							start: segment.start + (index / arr.length) * duration,
							end: segment.start + ((index + 1) / arr.length) * duration,
						}));

		if (words.length === 0) continue;

		let current: TimedCaptionWord[] = [];
		let currentText = "";

		const flush = () => {
			if (current.length === 0) return;
			const start = current[0].start;
			const last = current[current.length - 1];
			chunks.push({
				text: currentText.trim(),
				start,
				end: Math.max(last.end, start + 0.4),
				words: [...current],
			});
			current = [];
			currentText = "";
		};

		for (const word of words) {
			const candidate = currentText ? `${currentText} ${word.word}` : word.word;
			const wouldDuration = word.end - (current[0]?.start ?? word.start);
			const exceeds =
				current.length > 0 &&
				(candidate.length > maxChars || wouldDuration > maxDuration);
			if (exceeds) flush();
			current.push(word);
			currentText = currentText ? `${currentText} ${word.word}` : word.word;
		}
		flush();
	}

	return chunks;
}
