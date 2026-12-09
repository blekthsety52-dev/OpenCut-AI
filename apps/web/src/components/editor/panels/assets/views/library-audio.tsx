"use client";

import { useState } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-view";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
	BUNDLED_SAMPLE_AUDIO,
	CDN_SAMPLE_AUDIO,
	type SampleAudio,
} from "@/lib/library/catalog";
import { addSampleAudioToTimeline } from "@/lib/library/media-import";
import {
	CloudIcon,
	HardDriveIcon,
	PauseIcon,
	PlayIcon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

function AudioRow({ sample }: { sample: SampleAudio }) {
	const [isPlaying, setIsPlaying] = useState(false);
	const [isAdding, setIsAdding] = useState(false);
	const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

	const togglePlay = () => {
		if (isPlaying) {
			audio?.pause();
			setIsPlaying(false);
			return;
		}
		const next = new Audio(sample.url);
		next.addEventListener("ended", () => setIsPlaying(false));
		next.addEventListener("error", () => setIsPlaying(false));
		next.play().catch(() => setIsPlaying(false));
		setAudio(next);
		setIsPlaying(true);
	};

	const handleAdd = async () => {
		audio?.pause();
		setIsPlaying(false);
		setIsAdding(true);
		try {
			await addSampleAudioToTimeline({ sample });
		} finally {
			setIsAdding(false);
		}
	};

	return (
		<div className="group flex items-center gap-3 px-1 py-1.5">
			<button
				type="button"
				className="bg-accent flex size-9 shrink-0 items-center justify-center rounded-md"
				onClick={togglePlay}
			>
				<HugeiconsIcon
					icon={isPlaying ? PauseIcon : PlayIcon}
					className="size-4"
				/>
			</button>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm">{sample.name}</p>
				<p className="text-muted-foreground truncate text-xs">
					{sample.description}
					{sample.duration ? ` · ${Math.round(sample.duration)}s` : ""}
				</p>
			</div>
			<Button
				variant="text"
				size="icon"
				className="text-muted-foreground hover:text-foreground !opacity-100"
				onClick={handleAdd}
				disabled={isAdding}
				title="Add to timeline"
			>
				<HugeiconsIcon icon={PlusSignIcon} />
			</Button>
		</div>
	);
}

function SectionLabel({
	icon,
	children,
}: {
	icon: typeof HardDriveIcon;
	children: React.ReactNode;
}) {
	return (
		<div className="text-muted-foreground flex items-center gap-1.5 px-1 pt-3 pb-1.5 text-[11px] font-medium tracking-wide uppercase">
			<HugeiconsIcon icon={icon} className="size-3.5" />
			{children}
		</div>
	);
}

export function LibraryAudioView() {
	return (
		<PanelView title="Audio Tracks" hideHeader>
			<ScrollArea className="h-full">
				<div className="flex flex-col gap-1 p-2">
					<SectionLabel icon={HardDriveIcon}>Bundled Loops</SectionLabel>
					<div className="flex flex-col">
						{BUNDLED_SAMPLE_AUDIO.map((sample) => (
							<AudioRow key={sample.id} sample={sample} />
						))}
					</div>

					<Separator className="my-2" />
					<SectionLabel icon={CloudIcon}>Music Beds</SectionLabel>
					<div className="flex flex-col">
						{CDN_SAMPLE_AUDIO.map((sample) => (
							<AudioRow key={sample.id} sample={sample} />
						))}
					</div>
				</div>
			</ScrollArea>
		</PanelView>
	);
}
