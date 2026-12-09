import { toast } from "sonner";
import { EditorCore } from "@/core";
import { processMediaAssets } from "@/lib/media/processing";
import {
	buildElementFromMedia,
	buildLibraryAudioElement,
} from "@/lib/timeline/element-utils";
import { TIMELINE_CONSTANTS } from "@/constants/timeline-constants";
import type { SampleAudio } from "./catalog";

/** Fetch remote bytes, falling back to the server-side proxy on CORS failure. */
async function fetchRemoteBlob(url: string): Promise<Blob> {
	try {
		const response = await fetch(url);
		if (!response.ok) {
			throw new Error(`Download failed: ${response.status}`);
		}
		return await response.blob();
	} catch (error) {
		if (error instanceof Error && error.message.startsWith("Download failed")) {
			throw error;
		}
		// likely a CORS failure — retry through the same-origin proxy
		const proxied = await fetch(
			`/api/proxy-media?url=${encodeURIComponent(url)}`,
		);
		if (!proxied.ok) {
			throw new Error(`Download failed: ${proxied.status}`);
		}
		return await proxied.blob();
	}
}

function fileNameFromUrl({ url, fallback }: { url: string; fallback: string }) {
	try {
		const name = new URL(url, window.location.origin).pathname
			.split("/")
			.pop();
		return name || fallback;
	} catch {
		return fallback;
	}
}

function mimeFromUrl(url: string): string {
	const lower = url.toLowerCase();
	if (lower.includes(".mp3")) return "audio/mpeg";
	if (lower.includes(".wav")) return "audio/wav";
	if (lower.includes(".ogg")) return "audio/ogg";
	if (lower.includes(".m4a")) return "audio/mp4";
	if (lower.includes(".webm")) return "video/webm";
	if (lower.includes(".mov")) return "video/quicktime";
	return "video/mp4";
}

/**
 * Download a remote video/image, register it in the media bin, and insert it
 * onto the timeline at the playhead. Shows progress toasts for large files.
 */
export async function importRemoteVideoToTimeline({
	url,
	name,
}: {
	url: string;
	name: string;
}): Promise<boolean> {
	const editor = EditorCore.getInstance();
	const activeProject = editor.project.getActive();
	if (!activeProject) {
		toast.error("No active project");
		return false;
	}

	const toastId = toast.loading(`Importing ${name}...`);
	try {
		const blob = await fetchRemoteBlob(url);
		const fileName = fileNameFromUrl({ url, fallback: name });
		const file = new File([blob], fileName, {
			type: blob.type || mimeFromUrl(url),
		});

		const [asset] = await processMediaAssets({ files: [file] });
		if (!asset) throw new Error("Unsupported media format");

		const mediaId = await editor.media.addMediaAsset({
			projectId: activeProject.metadata.id,
			asset,
		});

		const element = buildElementFromMedia({
			mediaId,
			mediaType: asset.type,
			name: asset.name,
			duration:
				asset.duration ?? TIMELINE_CONSTANTS.DEFAULT_ELEMENT_DURATION,
			startTime: editor.playback.getCurrentTime(),
		});
		editor.timeline.insertElement({
			element,
			placement: { mode: "auto" },
		});

		toast.success(`Added ${name} to timeline`, { id: toastId });
		return true;
	} catch (error) {
		console.error("Failed to import remote video:", error);
		toast.error(`Failed to import ${name}`, { id: toastId });
		return false;
	}
}

/**
 * Stream a remote audio track onto the timeline as a library element —
 * no media-bin import needed (same approach as the Sounds panel).
 */
export async function addSampleAudioToTimeline({
	sample,
}: {
	sample: SampleAudio;
}): Promise<boolean> {
	const editor = EditorCore.getInstance();
	const currentTime = editor.playback.getCurrentTime();
	const toastId = toast.loading(`Loading ${sample.name}...`);

	try {
		const blob = await fetchRemoteBlob(sample.url);
		const arrayBuffer = await blob.arrayBuffer();
		const audioContext = new AudioContext();
		const buffer = await audioContext.decodeAudioData(arrayBuffer);
		audioContext.close();

		const tracks = editor.timeline.getTracks();
		const audioTrack = tracks.find((track) => track.type === "audio");
		const trackId = audioTrack
			? audioTrack.id
			: editor.timeline.addTrack({ type: "audio" });

		const element = buildLibraryAudioElement({
			sourceUrl: sample.url,
			name: sample.name,
			duration: buffer.duration,
			startTime: currentTime,
			buffer,
		});

		editor.timeline.insertElement({
			placement: { mode: "explicit", trackId },
			element,
		});

		toast.success(`Added ${sample.name} to timeline`, { id: toastId });
		return true;
	} catch (error) {
		console.error("Failed to add sample audio:", error);
		toast.error(`Failed to load ${sample.name}`, { id: toastId });
		return false;
	}
}

export async function importSampleVideoToTimeline({
	sample,
}: {
	sample: { name: string; url: string };
}): Promise<boolean> {
	return importRemoteVideoToTimeline({ url: sample.url, name: sample.name });
}
