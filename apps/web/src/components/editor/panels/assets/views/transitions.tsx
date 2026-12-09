"use client";

import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
	getAllTransitions,
	getTransition,
	type TransitionDefinition,
} from "@/lib/transitions";
import { useEditor } from "@/hooks/use-editor";
import {
	AddTransitionCommand,
	RemoveTransitionCommand,
} from "@/lib/commands/timeline/element/transitions/add-transition";
import { BatchCommand } from "@/lib/commands";
import { isVisualElement } from "@/lib/timeline";
import type { VisualElement } from "@/types/timeline";
import { cn } from "@/utils/ui";
import { Search01Icon, MagicWand05Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

const CATEGORY_LABELS: Record<string, string> = {
	dissolve: "Dissolve",
	slide: "Slide",
	wipe: "Wipe",
	zoom: "Zoom",
	dip: "Dip",
	iris: "Iris",
	morph: "Morph",
	distortion: "Distortion",
	burn: "Burn",
	peel: "Peel",
	spin: "Spin",
	cube: "Cube",
	pattern: "Pattern",
};

const CATEGORY_ORDER = [
	"dissolve",
	"slide",
	"wipe",
	"zoom",
	"dip",
	"iris",
	"morph",
	"distortion",
	"burn",
	"peel",
	"spin",
	"cube",
	"pattern",
];

interface TransitionPreset {
	name: string;
	description: string;
	transitions: string[];
}

const TRANSITION_PRESETS: TransitionPreset[] = [
	{
		name: "Cinematic",
		description: "Film-burn, dip-to-black and dissolves",
		transitions: ["film-burn", "dip-black", "cross-dissolve"],
	},
	{
		name: "Social",
		description: "Fast pushes, zooms and glitches",
		transitions: ["push", "zoom", "glitch", "slide-right"],
	},
	{
		name: "Clean",
		description: "Subtle dissolves and wipes",
		transitions: ["cross-dissolve", "wipe-left", "wipe-right", "fade-white"],
	},
	{
		name: "Retro",
		description: "Page peels, spins and clock wipes",
		transitions: ["page-peel", "spin", "clock-wipe", "checkerboard"],
	},
	{
		name: "Dramatic",
		description: "Iris, morph and deep dips",
		transitions: ["iris-wipe", "morph", "dip-black", "cube-spin"],
	},
];

interface VisualTarget {
	trackId: string;
	elementId: string;
	element: VisualElement;
}

export function TransitionsView() {
	const editor = useEditor();
	const transitions = getAllTransitions();
	const [search, setSearch] = useState("");
	const [duration, setDuration] = useState(0.5);

	const filtered = useMemo(() => {
		const term = search.trim().toLowerCase();
		if (!term) return transitions;
		return transitions.filter(
			(transition) =>
				transition.name.toLowerCase().includes(term) ||
				transition.keywords.some((keyword) =>
					keyword.toLowerCase().includes(term),
				) ||
				transition.type.includes(term),
		);
	}, [transitions, search]);

	const categories = useMemo(
		() =>
			CATEGORY_ORDER.filter((category) =>
				filtered.some((transition) => transition.category === category),
			),
		[filtered],
	);

	/** Selected visual elements, or every visual element on the timeline. */
	const getTargets = useCallback((): VisualTarget[] => {
		const tracks = editor.timeline.getTracks();
		const selected = editor.selection.getSelectedElements();

		const selectedTargets: VisualTarget[] = [];
		for (const ref of selected) {
			const track = tracks.find((t) => t.id === ref.trackId);
			const element = track?.elements.find((e) => e.id === ref.elementId);
			if (element && isVisualElement(element)) {
				selectedTargets.push({
					trackId: ref.trackId,
					elementId: ref.elementId,
					element,
				});
			}
		}
		if (selectedTargets.length > 0) return selectedTargets;

		return tracks
			.flatMap((track) =>
				track.elements.filter(isVisualElement).map((element) => ({
					trackId: track.id,
					elementId: element.id,
					element: element as VisualElement,
				})),
			)
			.sort((a, b) => a.element.startTime - b.element.startTime);
	}, [editor]);

	const applyTransition = useCallback(
		({ transitionType }: { transitionType: string }) => {
			const targets = getTargets();
			if (targets.length === 0) {
				toast.info("No visual clips on the timeline");
				return;
			}
			const count = targets.length;

			editor.command.execute({
				command: new BatchCommand(
					targets.map(
						(target) =>
							new AddTransitionCommand({
								trackId: target.trackId,
								elementId: target.elementId,
								transitionType,
								duration,
							}),
					),
				),
			});
			toast.success(
				`Applied ${getTransition({ transitionType }).name} to ${count} clip${count === 1 ? "" : "s"}`,
			);
		},
		[editor, getTargets, duration],
	);

	const applyPreset = useCallback(
		({ preset }: { preset: TransitionPreset }) => {
			const targets = getTargets();
			if (targets.length === 0) {
				toast.info("No visual clips on the timeline");
				return;
			}
			editor.command.execute({
				command: new BatchCommand(
					targets.map(
						(target, index) =>
							new AddTransitionCommand({
								trackId: target.trackId,
								elementId: target.elementId,
								transitionType:
									preset.transitions[index % preset.transitions.length],
								duration,
							}),
					),
				),
			});
			toast.success(
				`Applied "${preset.name}" preset to ${targets.length} clip${targets.length === 1 ? "" : "s"}`,
			);
		},
		[editor, getTargets, duration],
	);

	const removeSelectedTransition = useCallback(() => {
		const selected = editor.selection.getSelectedElements();
		const commands: RemoveTransitionCommand[] = [];
		for (const ref of selected) {
			const tracks = editor.timeline.getTracks();
			const track = tracks.find((t) => t.id === ref.trackId);
			const element = track?.elements.find((e) => e.id === ref.elementId);
			if (element && isVisualElement(element) && element.transitionOut) {
				commands.push(
					new RemoveTransitionCommand({
						trackId: ref.trackId,
						elementId: ref.elementId,
					}),
				);
			}
		}
		if (commands.length === 0) {
			toast.info("Selected clip has no outgoing transition");
			return;
		}
		editor.command.execute({
			command: new BatchCommand(commands),
		});
	}, [editor]);

	const selectedHasTransition = useMemo(() => {
		const selected = editor.selection.getSelectedElements();
		if (selected.length === 0) return false;
		const tracks = editor.timeline.getTracks();
		return selected.some((ref) => {
			const track = tracks.find((t) => t.id === ref.trackId);
			const element = track?.elements.find((e) => e.id === ref.elementId);
			return !!element && isVisualElement(element) && !!element.transitionOut;
		});
	}, [editor]);

	return (
		<PanelView title="Transitions">
			{/* Presets */}
			<div className="px-1 pb-2">
				<p className="text-muted-foreground mb-1.5 flex items-center gap-1 text-[11px] font-medium">
					<HugeiconsIcon icon={MagicWand05Icon} className="size-3.5" />
					Preset packs — applied across selected clips, or all clips
				</p>
				<div className="grid grid-cols-2 gap-1.5">
					{TRANSITION_PRESETS.map((preset) => (
						<button
							key={preset.name}
							type="button"
							onClick={() => applyPreset({ preset })}
							className={cn(
								"rounded-md border p-2 text-left",
								"hover:bg-accent/50 transition-colors cursor-pointer",
							)}
						>
							<p className="text-xs font-medium">{preset.name}</p>
							<p className="text-muted-foreground mt-0.5 text-[10px] leading-tight">
								{preset.description}
							</p>
						</button>
					))}
				</div>
			</div>

			{/* Duration + search */}
			<div className="flex flex-col gap-2 border-y px-1 py-2">
				<div className="flex items-center gap-2">
					<span className="text-muted-foreground w-14 shrink-0 text-[11px]">
						Duration
					</span>
					<Slider
						value={[duration]}
						onValueChange={([value]) => setDuration(value)}
						min={0.2}
						max={2}
						step={0.05}
						className="flex-1"
					/>
					<span className="w-10 text-right text-[11px] tabular-nums">
						{duration.toFixed(2)}s
					</span>
				</div>
				<div className="relative">
					<HugeiconsIcon
						icon={Search01Icon}
						className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2"
					/>
					<Input
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder="Search transitions…"
						className="h-7 pl-7 text-xs"
					/>
				</div>
				{selectedHasTransition && (
					<Button
						variant="outline"
						size="sm"
						className="h-7 text-xs"
						onClick={removeSelectedTransition}
					>
						Remove transition from selection
					</Button>
				)}
			</div>

			{/* Library */}
			<div className="pt-2">
				<p className="text-muted-foreground px-1 pb-1.5 text-[11px]">
					Click a transition to apply it to the selected clip's outgoing edge —
					or to all clips when nothing is selected.
				</p>
				{categories.map((category) => (
					<div key={category} className="mb-3">
						<h3 className="text-muted-foreground mb-1.5 px-1 text-[11px] font-medium">
							{CATEGORY_LABELS[category] ?? category}
						</h3>
						<div
							className="grid gap-1.5"
							style={{
								gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))",
							}}
						>
							{filtered
								.filter((t) => t.category === category)
								.map((transition) => (
									<TransitionItem
										key={transition.type}
										transition={transition}
										onApply={applyTransition}
									/>
								))}
						</div>
					</div>
				))}
				{filtered.length === 0 && (
					<p className="text-muted-foreground px-1 py-4 text-center text-xs">
						No transitions match “{search}”
					</p>
				)}
			</div>
		</PanelView>
	);
}

function TransitionItem({
	transition,
	onApply,
}: {
	transition: TransitionDefinition;
	onApply: ({ transitionType }: { transitionType: string }) => void;
}) {
	return (
		<button
			type="button"
			onClick={() => onApply({ transitionType: transition.type })}
			className={cn(
				"flex flex-col items-center gap-1 rounded-md border p-1.5",
				"hover:bg-accent/50 transition-colors cursor-pointer",
				"focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
			)}
		>
			<TransitionPreview type={transition.type} />
			<span className="w-full truncate text-center text-[10px] leading-tight">
				{transition.name}
			</span>
		</button>
	);
}

const PREVIEW_KEYFRAMES = `
@keyframes tp-fade { 0%,100% { opacity: 1 } 50% { opacity: 0.45 } }
@keyframes tp-slide { 0%,100% { transform: translateX(0) } 50% { transform: translateX(-35%) } }
@keyframes tp-slide-right { 0%,100% { transform: translateX(0) } 50% { transform: translateX(35%) } }
@keyframes tp-zoom { 0%,100% { transform: scale(1) } 50% { transform: scale(1.6) } }
@keyframes tp-spin { 0% { transform: rotate(0) } 100% { transform: rotate(360deg) } }
@keyframes tp-wipe { 0%,100% { clip-path: inset(0 0 0 0) } 50% { clip-path: inset(0 0 0 55%) } }
`;

/** Mini animated preview hinting at the transition style via CSS. */
function TransitionPreview({ type }: { type: string }) {
	const style = previewStyleFor({ type });
	return (
		<div className="relative size-10 overflow-hidden rounded bg-muted/60">
			<style>{PREVIEW_KEYFRAMES}</style>
			<div
				className="absolute inset-y-0 left-0 w-1/2 bg-primary/40"
				style={style}
			/>
			<div className="absolute inset-y-0 right-0 w-1/2 bg-primary/70" />
		</div>
	);
}

function previewStyleFor({ type }: { type: string }): React.CSSProperties {
	const anim = (name: string) =>
		`${name} 1.6s ease-in-out ${name === "tp-spin" ? "linear infinite" : "infinite"}`;
	switch (type) {
		case "slide-left":
		case "push":
		case "band-slide":
			return { animation: anim("tp-slide") };
		case "slide-right":
			return { animation: anim("tp-slide-right") };
		case "wipe-left":
		case "clock-wipe":
			return { animation: anim("tp-wipe") };
		case "zoom":
		case "dissolve-zoom":
			return { animation: anim("tp-zoom") };
		case "spin":
		case "cube-spin":
			return { animation: anim("tp-spin") };
		default:
			return { animation: anim("tp-fade") };
	}
}
