"use client";

import { useState } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-view";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
	BUNDLED_SAMPLE_VIDEOS,
	CDN_SAMPLE_VIDEOS,
	type SampleVideo,
} from "@/lib/library/catalog";
import { importSampleVideoToTimeline } from "@/lib/library/media-import";
import {
	CloudIcon,
	HardDriveIcon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function VideoCard({ sample }: { sample: SampleVideo }) {
	const [isImporting, setIsImporting] = useState(false);

	const handleAdd = async () => {
		setIsImporting(true);
		try {
			await importSampleVideoToTimeline({ sample });
		} finally {
			setIsImporting(false);
		}
	};

	return (
		<div className="group relative">
			<div className="bg-accent relative aspect-video w-full overflow-hidden rounded-sm">
				<video
					src={sample.url}
					muted
					playsInline
					preload="metadata"
					className="size-full object-cover"
				/>
				<Button
					variant="secondary"
					size="icon"
					className="absolute right-1.5 bottom-1.5 size-6 opacity-0 transition-opacity group-hover:opacity-100"
					onClick={handleAdd}
					disabled={isImporting}
					title="Download & add to timeline"
				>
					<HugeiconsIcon icon={PlusSignIcon} className="size-3.5" />
				</Button>
				{sample.duration > 0 && (
					<span className="bg-background/80 absolute bottom-1.5 left-1.5 rounded px-1 py-0.5 text-[10px]">
						{Math.round(sample.duration)}s
					</span>
				)}
			</div>
			<p
				className="text-muted-foreground mt-1 truncate text-[0.7rem]"
				title={sample.name}
			>
				{sample.name}
			</p>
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

export function LibrarySamplesView() {
	return (
		<PanelView title="Sample Clips" hideHeader>
			<ScrollArea className="h-full">
				<div className="flex flex-col gap-1 p-2">
					<SectionLabel icon={HardDriveIcon}>Bundled</SectionLabel>
					<div className="grid grid-cols-2 gap-2">
						{BUNDLED_SAMPLE_VIDEOS.map((sample) => (
							<VideoCard key={sample.id} sample={sample} />
						))}
					</div>

					<SectionLabel icon={CloudIcon}>Stock Samples</SectionLabel>
					<div className="grid grid-cols-2 gap-2">
						{CDN_SAMPLE_VIDEOS.map((sample) => (
							<VideoCard key={sample.id} sample={sample} />
						))}
					</div>
				</div>
			</ScrollArea>
		</PanelView>
	);
}
