import {
	resolveAudioBufferForElement,
	resolveAudioBufferForVideoElement,
} from "@/lib/media/audio";
import { canElementHaveAudio } from "@/lib/timeline/element-utils";
import { canTracktHaveAudio } from "@/lib/timeline";
import { mediaSupportsAudio } from "@/lib/media/media-utils";
import type { MediaAsset } from "@/types/assets";
import type { TimelineTrack } from "@/types/timeline";

export interface WaveformClip {
	elementId: string;
	name: string;
	startTime: number;
	duration: number;
	trimStart: number;
	/** interleaved [min, max] pairs, one pair per bucket */
	peaks: Float32Array | null;
	muted: boolean;
}

const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
const peaksCache = new Map<string, Float32Array | null>();
const PEAK_BUCKETS = 220;

function getCachedBuffer({
	cacheKey,
	resolve,
}: {
	cacheKey: string;
	resolve: () => Promise<AudioBuffer | null>;
}): Promise<AudioBuffer | null> {
	const existing = bufferCache.get(cacheKey);
	if (existing) return existing;
	const promise = resolve();
	bufferCache.set(cacheKey, promise);
	return promise;
}

/** Min/max peak pairs for the audible window of an AudioBuffer. */
export function computePeaks({
	buffer,
	startSeconds,
	endSeconds,
	buckets = PEAK_BUCKETS,
}: {
	buffer: AudioBuffer;
	startSeconds: number;
	endSeconds: number;
	buckets?: number;
}): Float32Array {
	const peaks = new Float32Array(buckets * 2);
	const sampleRate = buffer.sampleRate;
	const startSample = Math.max(0, Math.floor(startSeconds * sampleRate));
	const endSample = Math.min(buffer.length, Math.ceil(endSeconds * sampleRate));
	const span = Math.max(1, endSample - startSample);
	const channels = buffer.numberOfChannels;

	for (let bucket = 0; bucket < buckets; bucket++) {
		const bucketStart = startSample + Math.floor((bucket * span) / buckets);
		const bucketEnd = Math.min(
			endSample,
			startSample + Math.floor(((bucket + 1) * span) / buckets),
		);
		let min = 0;
		let max = 0;
		for (let channel = 0; channel < channels; channel++) {
			const data = buffer.getChannelData(channel);
			for (let i = bucketStart; i < bucketEnd; i++) {
				const value = data[i];
				if (value < min) min = value;
				if (value > max) max = value;
			}
		}
		peaks[bucket * 2] = min;
		peaks[bucket * 2 + 1] = max;
	}
	return peaks;
}

async function getPeaks({
	cacheKey,
	resolve,
	startSeconds,
	endSeconds,
}: {
	cacheKey: string;
	resolve: () => Promise<AudioBuffer | null>;
	startSeconds: number;
	endSeconds: number;
}): Promise<Float32Array | null> {
	const peaksKey = `${cacheKey}:${startSeconds.toFixed(2)}:${endSeconds.toFixed(2)}`;
	if (peaksCache.has(peaksKey)) return peaksCache.get(peaksKey) ?? null;

	const buffer = await getCachedBuffer({ cacheKey, resolve });
	const peaks = buffer
		? computePeaks({ buffer, startSeconds, endSeconds })
		: null;
	peaksCache.set(peaksKey, peaks);
	return peaks;
}

/**
 * Resolve waveform peak data for every audio-capable element on a track.
 * Buffers are decoded once per element and cached for the session.
 */
export async function getTrackWaveformClips({
	track,
	mediaAssets,
	audioContext,
}: {
	track: TimelineTrack;
	mediaAssets: MediaAsset[];
	audioContext: AudioContext;
}): Promise<WaveformClip[]> {
	if (!canTracktHaveAudio(track)) return [];

	const mediaMap = new Map<string, MediaAsset>(
		mediaAssets.map((media) => [media.id, media]),
	);
	const isTrackMuted = track.muted;

	const clips = await Promise.all(
		track.elements
			.filter((element) => canElementHaveAudio(element) && element.duration > 0)
			.map(async (element) => {
				const muted =
					("muted" in element && element.muted === true) || isTrackMuted;
				const base = {
					elementId: element.id,
					name: element.name,
					startTime: element.startTime,
					duration: element.duration,
					trimStart: element.trimStart,
					muted,
				};

				if (element.type === "audio") {
					const peaks = await getPeaks({
						cacheKey: `el:${element.id}`,
						resolve: () =>
							resolveAudioBufferForElement({
								element,
								mediaMap,
								audioContext,
							}),
						startSeconds: element.trimStart,
						endSeconds: element.trimStart + element.duration,
					});
					return { ...base, peaks };
				}

				if (element.type === "video") {
					const mediaAsset = mediaMap.get(element.mediaId);
					if (!mediaAsset || !mediaSupportsAudio({ media: mediaAsset })) {
						return null;
					}
					const peaks = await getPeaks({
						cacheKey: `el:${element.id}`,
						resolve: () =>
							resolveAudioBufferForVideoElement({
								mediaAsset,
								audioContext,
							}),
						startSeconds: element.trimStart,
						endSeconds: element.trimStart + element.duration,
					});
					return { ...base, peaks };
				}

				return null;
			}),
	);

	return clips.filter((clip): clip is WaveformClip => clip !== null);
}
