"use client";

import { useCallback, useState } from "react";
import { cn } from "@/utils/ui";
import { PanelView } from "./base-view";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useEditor } from "@/hooks/use-editor";
import {
	FILTER_PRESETS,
	type FilterPreset,
	colorAdjustEffectDefinition,
} from "@/lib/effects/definitions/color-adjust";
import { hasEffect, registerEffect } from "@/lib/effects/registry";
import { buildEffectElement } from "@/lib/timeline/element-utils";
import { toast } from "sonner";

interface GradeValues {
	brightness: number;
	contrast: number;
	saturation: number;
	temperature: number;
	tint: number;
	gamma: number;
	highlights: number;
	shadows: number;
	fade: number;
	vignette: number;
}

const DEFAULT_GRADE: GradeValues = {
	brightness: 0,
	contrast: 1,
	saturation: 1,
	temperature: 0,
	tint: 0,
	gamma: 1,
	highlights: 0,
	shadows: 0,
	fade: 0,
	vignette: 0,
};

const GRADE_SLIDERS: {
	key: keyof GradeValues;
	label: string;
	min: number;
	max: number;
	step: number;
	format: (v: number) => string;
}[] = [
	{
		key: "brightness",
		label: "Brightness",
		min: -0.5,
		max: 0.5,
		step: 0.01,
		format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}%`,
	},
	{
		key: "contrast",
		label: "Contrast",
		min: 0.2,
		max: 3,
		step: 0.01,
		format: (v) => `${Math.round(v * 100)}%`,
	},
	{
		key: "saturation",
		label: "Saturation",
		min: 0,
		max: 3,
		step: 0.01,
		format: (v) => `${Math.round(v * 100)}%`,
	},
	{
		key: "temperature",
		label: "Temperature",
		min: -1,
		max: 1,
		step: 0.01,
		format: (v) =>
			v < 0
				? `Cool ${Math.round(Math.abs(v) * 100)}`
				: v > 0
					? `Warm ${Math.round(v * 100)}`
					: "Neutral",
	},
	{
		key: "tint",
		label: "Tint",
		min: -1,
		max: 1,
		step: 0.01,
		format: (v) =>
			v < 0
				? `Green ${Math.round(Math.abs(v) * 100)}`
				: v > 0
					? `Magenta ${Math.round(v * 100)}`
					: "Neutral",
	},
	{
		key: "gamma",
		label: "Gamma",
		min: 0.3,
		max: 2.5,
		step: 0.01,
		format: (v) => v.toFixed(2),
	},
	{
		key: "highlights",
		label: "Highlights",
		min: -1,
		max: 1,
		step: 0.01,
		format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
	},
	{
		key: "shadows",
		label: "Shadows",
		min: -1,
		max: 1,
		step: 0.01,
		format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
	},
	{
		key: "fade",
		label: "Fade",
		min: 0,
		max: 1,
		step: 0.01,
		format: (v) => `${Math.round(v * 100)}%`,
	},
	{
		key: "vignette",
		label: "Vignette",
		min: 0,
		max: 1,
		step: 0.01,
		format: (v) => `${Math.round(v * 100)}%`,
	},
];

export function FiltersView() {
	const editor = useEditor();
	const [grade, setGrade] = useState<GradeValues>({ ...DEFAULT_GRADE });
	const [showCustom, setShowCustom] = useState(false);

	// Ensure color-adjust effect is registered
	if (!hasEffect({ effectType: "color-adjust" })) {
		registerEffect({ definition: colorAdjustEffectDefinition });
	}

	const resolveTargetRange = useCallback(() => {
		const selected = editor.selection.getSelectedElements();
		if (selected.length > 0) {
			const matched = editor.timeline.getElementsWithTracks({
				elements: selected,
			});
			if (matched.length > 0) {
				const el = matched[0].element;
				return { startTime: el.startTime, duration: el.duration };
			}
		}
		return { startTime: editor.playback.getCurrentTime(), duration: 5 };
	}, [editor]);

	const insertGrade = useCallback(
		({ params, name }: { params: Record<string, number>; name: string }) => {
			const { startTime, duration } = resolveTargetRange();
			const element = buildEffectElement({
				effectType: "color-adjust",
				startTime,
				duration,
			});
			element.params = { ...params };
			element.name = name;
			editor.timeline.insertElement({
				placement: { mode: "auto", trackType: "effect" },
				element,
			});
		},
		[editor, resolveTargetRange],
	);

	const handleApplyFilter = useCallback(
		(preset: FilterPreset) => {
			insertGrade({ params: preset.params, name: `Filter: ${preset.name}` });
			toast.success(`"${preset.name}" filter added to selected clip`);
		},
		[insertGrade],
	);

	const handleApplyGrade = useCallback(() => {
		insertGrade({ params: { ...grade }, name: "Custom Grade" });
		toast.success("Custom grade added to selected clip");
	}, [insertGrade, grade]);

	const handleGradeChange = useCallback(
		(key: keyof GradeValues, value: number) => {
			setGrade((prev) => ({ ...prev, [key]: value }));
		},
		[],
	);

	const handleLoadPresetIntoGrade = useCallback((preset: FilterPreset) => {
		setGrade({ ...DEFAULT_GRADE, ...preset.params });
		setShowCustom(true);
	}, []);

	return (
		<PanelView title="Color & Filters">
			<div className="flex flex-col gap-3">
				<p className="text-xs text-muted-foreground leading-relaxed">
					Click a preset to apply it to the selected clip — or to a 5s segment
					at the playhead. Tweak any preset in Custom Grade.
				</p>

				<div className="grid grid-cols-2 gap-2">
					{FILTER_PRESETS.map((preset) => (
						<div key={preset.id} className="group relative">
							<button
								type="button"
								onClick={() => handleApplyFilter(preset)}
								className={cn(
									"flex w-full flex-col items-center gap-1.5 rounded-lg border p-3",
									"hover:bg-accent/50 hover:border-primary/30 transition-colors cursor-pointer",
								)}
							>
								<div
									className="size-12 rounded-md border"
									style={{
										background: getFilterPreviewGradient(preset),
									}}
								/>
								<span className="text-[11px] font-medium">{preset.name}</span>
							</button>
							<button
								type="button"
								onClick={() => handleLoadPresetIntoGrade(preset)}
								className="text-muted-foreground hover:text-foreground absolute top-1 right-1 rounded bg-background/80 px-1 text-[9px] opacity-0 transition-opacity group-hover:opacity-100"
								title="Load into Custom Grade"
							>
								edit
							</button>
						</div>
					))}
				</div>

				{/* Custom grade */}
				<button
					type="button"
					onClick={() => setShowCustom((prev) => !prev)}
					className="text-muted-foreground hover:text-foreground flex items-center justify-between border-t pt-3 text-xs font-medium"
				>
					Custom Grade
					<span className="text-[10px]">{showCustom ? "−" : "+"}</span>
				</button>

				{showCustom && (
					<div className="flex flex-col gap-3">
						{GRADE_SLIDERS.map((slider) => (
							<div key={slider.key} className="flex flex-col gap-1">
								<div className="flex items-center justify-between">
									<Label className="text-[11px]">{slider.label}</Label>
									<span className="text-[10px] text-muted-foreground tabular-nums">
										{slider.format(grade[slider.key])}
									</span>
								</div>
								<input
									type="range"
									min={slider.min}
									max={slider.max}
									step={slider.step}
									value={grade[slider.key]}
									onChange={(event) =>
										handleGradeChange(
											slider.key,
											parseFloat(event.target.value),
										)
									}
									className="h-1 w-full accent-primary"
								/>
							</div>
						))}
						<div className="flex gap-2">
							<Button
								variant="outline"
								size="sm"
								className="flex-1"
								onClick={() => setGrade({ ...DEFAULT_GRADE })}
							>
								Reset
							</Button>
							<Button size="sm" className="flex-1" onClick={handleApplyGrade}>
								Apply Grade
							</Button>
						</div>
					</div>
				)}
			</div>
		</PanelView>
	);
}

function getFilterPreviewGradient(preset: FilterPreset): string {
	const { brightness, contrast, saturation, temperature, tint, fade } =
		preset.params;

	const warmth = temperature > 0 ? temperature * 40 : 0;
	const coolness = temperature < 0 ? Math.abs(temperature) * 40 : 0;
	const magenta = (tint ?? 0) > 0 ? (tint ?? 0) * 30 : 0;
	const green = (tint ?? 0) < 0 ? Math.abs(tint ?? 0) * 25 : 0;
	const lift = (fade ?? 0) * 60;
	const r = Math.round(
		Math.min(
			255,
			Math.max(
				0,
				128 +
					brightness * 200 +
					warmth +
					magenta -
					green +
					lift +
					(contrast - 1) * 30,
			),
		),
	);
	const g = Math.round(
		Math.min(
			255,
			Math.max(
				0,
				128 +
					brightness * 200 +
					lift -
					magenta * 0.5 -
					green * 0.5 +
					(contrast - 1) * 20,
			),
		),
	);
	const b = Math.round(
		Math.min(
			255,
			Math.max(
				0,
				128 +
					brightness * 200 +
					coolness +
					magenta * 0.7 -
					green +
					lift +
					(contrast - 1) * 30,
			),
		),
	);

	if (saturation < 0.1) {
		const gray = Math.round(128 + brightness * 200 + lift);
		return `linear-gradient(135deg, rgb(${gray},${gray},${gray}), rgb(${Math.max(0, gray - 40)},${Math.max(0, gray - 40)},${Math.max(0, gray - 40)}))`;
	}

	return `linear-gradient(135deg, rgb(${r},${g},${b}), rgb(${Math.max(0, r - 50)},${Math.max(0, g - 30)},${Math.max(0, b - 50)}))`;
}
