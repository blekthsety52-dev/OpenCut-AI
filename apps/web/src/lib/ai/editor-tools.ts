/**
 * Editor tool registry — the programmatic editing engine behind the AI agent.
 *
 * Each tool maps an LLM function call to real editor operations (all executed
 * through undoable commands via EditorCore). Handlers return a short string
 * result that is fed back to the LLM on the next agent-loop turn.
 */

import { EditorCore } from "@/core";
import {
	buildEffectElement,
	buildTextElement,
	getElementsAtTime,
	isVisualElement,
} from "@/lib/timeline/element-utils";
import {
	AddTransitionCommand,
	RemoveTransitionCommand,
} from "@/lib/commands/timeline/element/transitions/add-transition";
import { BatchCommand } from "@/lib/commands";
import {
	FILTER_PRESETS,
	colorAdjustEffectDefinition,
} from "@/lib/effects/definitions/color-adjust";
import { hasEffect, registerEffect } from "@/lib/effects/registry";
import type {
	TimelineElement,
	TimelineTrack,
	TrackType,
} from "@/types/timeline";
import type { ExportFormat, ExportQuality } from "@/types/export";

export interface ToolCall {
	name: string;
	arguments: Record<string, unknown>;
}

export interface ToolCallOutcome {
	name: string;
	arguments: Record<string, unknown>;
	ok: boolean;
	result: string;
}

interface ElementRef {
	trackId: string;
	elementId: string;
}

function num(value: unknown, fallback?: number): number | undefined {
	const n = typeof value === "string" ? Number(value) : value;
	return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}

function str(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

function bool(value: unknown): boolean | undefined {
	return typeof value === "boolean" ? value : undefined;
}

/** Resolve tool args to concrete timeline element refs. */
function resolveTargets({ args }: { args: Record<string, unknown> }): {
	refs: ElementRef[];
	note?: string;
} {
	const editor = EditorCore.getInstance();
	const tracks = editor.timeline.getTracks();
	const elementId = str(args.element_id);
	const trackId = str(args.track_id);
	const time = num(args.time);

	const findElement = (id: string) => {
		for (const track of tracks) {
			const element = track.elements.find((e) => e.id === id);
			if (element) return { trackId: track.id, element };
		}
		return null;
	};

	if (elementId) {
		const found = findElement(elementId);
		if (!found) return { refs: [], note: `element ${elementId} not found` };
		if (trackId && found.trackId !== trackId) {
			return {
				refs: [],
				note: `element ${elementId} is not on track ${trackId}`,
			};
		}
		return {
			refs: [{ trackId: found.trackId, elementId: found.element.id }],
		};
	}

	if (time !== undefined) {
		return {
			refs: getElementsAtTime({ tracks, time }).map((r) => ({
				trackId: r.trackId,
				elementId: r.elementId,
			})),
			note: `resolved by time ${time}s`,
		};
	}

	if (trackId) {
		const track = tracks.find((t) => t.id === trackId);
		if (!track) return { refs: [], note: `track ${trackId} not found` };
		return {
			refs: track.elements.map((e) => ({
				trackId: track.id,
				elementId: e.id,
			})),
			note: `all elements on track ${track.name ?? trackId}`,
		};
	}

	// Default: selected elements, else whatever is under the playhead.
	const selected = editor.selection.getSelectedElements();
	if (selected.length > 0) {
		return { refs: selected, note: "selected elements" };
	}
	const playhead = editor.playback.getCurrentTime();
	const atPlayhead = getElementsAtTime({ tracks, time: playhead });
	return {
		refs: atPlayhead,
		note: atPlayhead.length
			? `elements at playhead ${playhead.toFixed(1)}s`
			: `nothing at playhead ${playhead.toFixed(1)}s — pass element_id`,
	};
}

/**
 * Transition targets: explicit ids/time win; otherwise selected clips; if
 * nothing is selected, every visual clip on the timeline (matching the
 * transitions panel's "apply to all" behavior).
 */
function resolveTransitionTargets({
	args,
}: {
	args: Record<string, unknown>;
}): { refs: ElementRef[] } {
	const editor = EditorCore.getInstance();
	const hasExplicit =
		str(args.element_id) || str(args.track_id) || num(args.time) !== undefined;
	if (hasExplicit) {
		const { refs } = resolveTargets({ args });
		return {
			refs: refs.filter((ref) => {
				const found = describeElements({ refs: [ref] })[0];
				return !!found && isVisualElement(found.element);
			}),
		};
	}
	const selected = editor.selection.getSelectedElements();
	const candidates =
		selected.length > 0
			? selected
			: editor.timeline
					.getTracks()
					.flatMap((track) =>
						track.elements
							.filter(isVisualElement)
							.map((e) => ({ trackId: track.id, elementId: e.id })),
					);
	return { refs: candidates };
}

function describeElements({
	refs,
}: {
	refs: ElementRef[];
}): Array<{ element: TimelineElement; track: TimelineTrack }> {
	const editor = EditorCore.getInstance();
	return editor.timeline
		.getElementsWithTracks({ elements: refs })
		.map(({ element, track }) => ({ element, track }));
}

function timelineSummary(): string {
	const editor = EditorCore.getInstance();
	const project = editor.project.getActiveOrNull();
	const tracks = editor.timeline.getTracks();
	const canvas = project?.settings.canvasSize;
	const lines: string[] = [];
	lines.push(
		`canvas=${canvas ? `${canvas.width}x${canvas.height}` : "?"} fps=${project?.settings.fps ?? "?"} playhead=${editor.playback.getCurrentTime().toFixed(2)}s tracks=${tracks.length}`,
	);
	for (const track of tracks) {
		const elems = track.elements
			.map(
				(e) =>
					`    - ${e.id} "${e.name}" type=${e.type} ${e.startTime.toFixed(2)}s→${(e.startTime + e.duration).toFixed(2)}s (${e.duration.toFixed(2)}s)`,
			)
			.join("\n");
		lines.push(
			`track ${track.id} "${track.name}" type=${track.type}:\n${elems || "    (empty)"}`,
		);
	}
	return lines.join("\n");
}

const POSITION_Y_RATIO: Record<string, number> = {
	top: -0.34,
	center: 0,
	bottom: 0.36,
};

const CANVAS_PRESETS: Record<string, { width: number; height: number }> = {
	"16:9": { width: 1920, height: 1080 },
	"9:16": { width: 1080, height: 1920 },
	"1:1": { width: 1080, height: 1080 },
	"4:5": { width: 1080, height: 1350 },
};

export async function executeToolCall(
	call: ToolCall,
): Promise<ToolCallOutcome> {
	const editor = EditorCore.getInstance();
	const args = call.arguments ?? {};
	const base = { name: call.name, arguments: args };

	try {
		switch (call.name) {
			case "get_timeline_state":
				return { ...base, ok: true, result: timelineSummary() };

			case "get_elements_at_time": {
				const time = num(args.time);
				if (time === undefined) throw new Error("time is required");
				const refs = getElementsAtTime({
					tracks: editor.timeline.getTracks(),
					time,
				});
				const details = describeElements({ refs });
				const summary =
					details
						.map(
							({ element, track }) =>
								`${element.id} "${element.name}" (${element.type}) on ${track.name} ${element.startTime.toFixed(2)}s→${(element.startTime + element.duration).toFixed(2)}s`,
						)
						.join("\n") || "no elements at that time";
				return { ...base, ok: true, result: summary };
			}

			case "split_clip": {
				const time = num(args.time);
				if (time === undefined) throw new Error("time is required");
				const { refs } = resolveTargets({ args });
				if (refs.length === 0) throw new Error("no clip to split");
				editor.timeline.splitElements({ elements: refs, splitTime: time });
				return {
					...base,
					ok: true,
					result: `split ${refs.length} clip(s) at ${time.toFixed(2)}s`,
				};
			}

			case "delete_clip": {
				const { refs } = resolveTargets({ args });
				if (refs.length === 0) throw new Error("no clip to delete");
				editor.timeline.deleteElements({ elements: refs });
				return { ...base, ok: true, result: `deleted ${refs.length} clip(s)` };
			}

			case "trim_clip": {
				const start = num(args.start);
				const end = num(args.end);
				const { refs } = resolveTargets({ args });
				if (refs.length === 0) throw new Error("no clip to trim");
				const details = describeElements({ refs });
				const updates = details.map(({ element, track }) => {
					const newStart = start ?? element.startTime;
					const oldEnd = element.startTime + element.duration;
					const newEnd = end ?? oldEnd;
					const duration = Math.max(0.1, newEnd - newStart);
					return {
						trackId: track.id,
						elementId: element.id,
						updates: { startTime: newStart, duration },
					};
				});
				editor.timeline.updateElements({ updates });
				return {
					...base,
					ok: true,
					result: `trimmed ${updates.length} clip(s)`,
				};
			}

			case "move_clip": {
				const toTime = num(args.to_time);
				if (toTime === undefined) throw new Error("to_time is required");
				const { refs } = resolveTargets({ args });
				if (refs.length === 0) throw new Error("no clip to move");
				const details = describeElements({ refs });
				const updates = details.map(({ element, track }) => ({
					trackId: track.id,
					elementId: element.id,
					updates: { startTime: Math.max(0, toTime) },
				}));
				editor.timeline.updateElements({ updates });
				return {
					...base,
					ok: true,
					result: `moved ${updates.length} clip(s) to ${toTime.toFixed(2)}s`,
				};
			}

			case "set_volume": {
				const volume = num(args.volume);
				if (volume === undefined) throw new Error("volume is required");
				const muted = bool(args.muted);
				const { refs } = resolveTargets({ args });
				if (refs.length === 0) throw new Error("no clip/track matched");
				const details = describeElements({ refs });
				const updates = details
					.filter(({ element }) => ["audio", "video"].includes(element.type))
					.map(({ element, track }) => ({
						trackId: track.id,
						elementId: element.id,
						updates: {
							volume: Math.min(2, Math.max(0, volume)),
							...(muted !== undefined ? { muted } : {}),
						},
					}));
				if (updates.length === 0)
					throw new Error("no audio-capable clips matched");
				editor.timeline.updateElements({ updates });
				return {
					...base,
					ok: true,
					result: `set volume=${volume} on ${updates.length} clip(s)${muted !== undefined ? `, muted=${muted}` : ""}`,
				};
			}

			case "add_text": {
				const text = str(args.text);
				if (!text) throw new Error("text is required");
				const project = editor.project.getActiveOrNull();
				const canvasHeight = project?.settings.canvasSize.height ?? 1080;
				const position = str(args.position) ?? "bottom";
				const yRatio = POSITION_Y_RATIO[position] ?? 0.36;
				const start = num(args.start) ?? editor.playback.getCurrentTime();
				const duration = num(args.duration) ?? 3;
				const element = buildTextElement({
					raw: {
						content: text,
						name: text.slice(0, 30),
						duration,
						fontSize: Math.min(200, Math.max(4, num(args.font_size) ?? 48)),
						...(str(args.color) ? { color: str(args.color) } : {}),
						...(str(args.font_family)
							? { fontFamily: str(args.font_family) }
							: {}),
						transform: {
							scale: 1,
							position: { x: 0, y: yRatio * canvasHeight },
							rotate: 0,
						},
					},
					startTime: start,
				});
				editor.timeline.insertElement({
					element,
					placement: { mode: "auto", trackType: "text" as TrackType },
				});
				return {
					...base,
					ok: true,
					result: `added text "${text.slice(0, 40)}" at ${start.toFixed(1)}s (${position})`,
				};
			}

			case "add_transition": {
				const transitionType = str(args.type);
				if (!transitionType) throw new Error("type is required");
				const duration = num(args.duration) ?? 0.5;
				const { refs } = resolveTransitionTargets({ args });
				if (refs.length === 0) throw new Error("no visual clips matched");
				const targets = refs;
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
				return {
					...base,
					ok: true,
					result: `added "${transitionType}" transition (${duration}s) to ${targets.length} clip(s)`,
				};
			}

			case "remove_transition": {
				const { refs } = resolveTransitionTargets({ args });
				const commands: RemoveTransitionCommand[] = [];
				for (const ref of refs) {
					const found = describeElements({ refs: [ref] })[0];
					if (
						found &&
						isVisualElement(found.element) &&
						found.element.transitionOut
					) {
						commands.push(
							new RemoveTransitionCommand({
								trackId: ref.trackId,
								elementId: ref.elementId,
							}),
						);
					}
				}
				if (commands.length === 0) throw new Error("no transitions to remove");
				editor.command.execute({ command: new BatchCommand(commands) });
				return {
					...base,
					ok: true,
					result: `removed transition from ${commands.length} clip(s)`,
				};
			}

			case "apply_color_grade": {
				const params = args.params;
				if (!params || typeof params !== "object") {
					throw new Error("params object is required");
				}
				if (!hasEffect({ effectType: "color-adjust" })) {
					registerEffect({ definition: colorAdjustEffectDefinition });
				}
				const { refs } = resolveTargets({ args });
				const details = describeElements({ refs });
				const visual = details.filter(({ element }) =>
					isVisualElement(element),
				);
				const target = visual[0] ?? details[0];
				if (!target) throw new Error("no clip matched for grading");
				const start = num(args.start) ?? target.element.startTime;
				const duration = num(args.duration) ?? target.element.duration;
				const element = buildEffectElement({
					effectType: "color-adjust",
					startTime: start,
					duration,
				});
				element.params = Object.fromEntries(
					Object.entries(params as Record<string, unknown>)
						.map(([k, v]) => [k, Number(v)])
						.filter(([, v]) => Number.isFinite(v)),
				);
				element.name = str(args.name) ?? "AI Color Grade";
				editor.timeline.insertElement({
					element,
					placement: { mode: "auto", trackType: "effect" as TrackType },
				});
				return {
					...base,
					ok: true,
					result: `applied color grade over ${start.toFixed(1)}s+${duration.toFixed(1)}s`,
				};
			}

			case "apply_filter_preset": {
				const presetName = str(args.preset);
				if (!presetName) throw new Error("preset is required");
				const preset = FILTER_PRESETS.find(
					(p) => p.name.toLowerCase() === presetName.toLowerCase(),
				);
				if (!preset) {
					throw new Error(
						`unknown preset "${presetName}". Available: ${FILTER_PRESETS.map((p) => p.name).join(", ")}`,
					);
				}
				if (!hasEffect({ effectType: "color-adjust" })) {
					registerEffect({ definition: colorAdjustEffectDefinition });
				}
				const { refs } = resolveTargets({ args });
				const details = describeElements({ refs });
				const target =
					details.find(({ element }) => isVisualElement(element)) ?? details[0];
				if (!target) throw new Error("no clip matched");
				const start = num(args.start) ?? target.element.startTime;
				const duration = num(args.duration) ?? target.element.duration;
				const element = buildEffectElement({
					effectType: "color-adjust",
					startTime: start,
					duration,
				});
				element.params = { ...preset.params };
				element.name = `Filter: ${preset.name}`;
				editor.timeline.insertElement({
					element,
					placement: { mode: "auto", trackType: "effect" as TrackType },
				});
				return {
					...base,
					ok: true,
					result: `applied "${preset.name}" filter`,
				};
			}

			case "set_canvas_size": {
				const preset = str(args.preset);
				const project = editor.project.getActiveOrNull();
				if (!project) throw new Error("no active project");
				let canvasSize: { width: number; height: number } | null = null;
				if (preset === "source") {
					canvasSize =
						project.settings.originalCanvasSize ?? project.settings.canvasSize;
				} else if (preset && CANVAS_PRESETS[preset]) {
					canvasSize = CANVAS_PRESETS[preset];
				} else {
					const w = num(args.width);
					const h = num(args.height);
					if (w && h) canvasSize = { width: w, height: h };
				}
				if (!canvasSize) {
					throw new Error(
						"provide preset (16:9|9:16|1:1|4:5|source) or width+height",
					);
				}
				await editor.project.updateSettings({
					settings: { canvasSize },
				});
				return {
					...base,
					ok: true,
					result: `canvas set to ${canvasSize.width}x${canvasSize.height}`,
				};
			}

			case "set_fps": {
				const fps = num(args.fps);
				if (!fps || fps <= 0 || fps > 120) throw new Error("invalid fps");
				await editor.project.updateSettings({ settings: { fps } });
				return { ...base, ok: true, result: `fps set to ${fps}` };
			}

			case "seek_to": {
				const time = num(args.time);
				if (time === undefined) throw new Error("time is required");
				editor.playback.seek({ time });
				return { ...base, ok: true, result: `playhead at ${time.toFixed(2)}s` };
			}

			case "export_project": {
				const format = (str(args.format) ?? "mp4") as ExportFormat;
				const quality = (str(args.quality) ?? "high") as ExportQuality;
				const result = await editor.project.export({
					options: { format, quality },
				});
				return {
					...base,
					ok: result.success,
					result: result.success
						? `export finished (${format}/${quality})`
						: `export failed: ${result.error ?? "unknown error"}`,
				};
			}

			default:
				return { ...base, ok: false, result: `unknown tool: ${call.name}` };
		}
	} catch (error) {
		return {
			...base,
			ok: false,
			result: error instanceof Error ? error.message : String(error),
		};
	}
}

/** Human-readable one-line summary of a tool call for the chat UI. */
export function describeToolCall(call: ToolCall): string {
	const a = call.arguments ?? {};
	const target =
		str(a.element_id) ??
		(str(a.track_id) ? `track ${str(a.track_id)}` : undefined) ??
		(num(a.time) !== undefined ? `@${num(a.time)}s` : undefined) ??
		"selection/playhead";
	switch (call.name) {
		case "get_timeline_state":
			return "Read timeline state";
		case "get_elements_at_time":
			return `Inspect clips at ${num(a.time)?.toFixed(1) ?? "?"}s`;
		case "split_clip":
			return `Split clip at ${num(a.time)?.toFixed(2) ?? "?"}s`;
		case "delete_clip":
			return `Delete clip (${target})`;
		case "trim_clip":
			return `Trim clip ${a.start !== undefined ? `from ${num(a.start)?.toFixed(1)}s` : ""}${a.end !== undefined ? ` to ${num(a.end)?.toFixed(1)}s` : ""}`;
		case "move_clip":
			return `Move clip to ${num(a.to_time)?.toFixed(2) ?? "?"}s`;
		case "set_volume":
			return `Set volume ${num(a.volume) ?? "?"}${a.muted !== undefined ? `, muted=${a.muted}` : ""}`;
		case "add_text":
			return `Add text "${String(a.text ?? "").slice(0, 30)}"`;
		case "add_transition":
			return `Add ${str(a.type) ?? "?"} transition (${num(a.duration) ?? 0.5}s)`;
		case "remove_transition":
			return `Remove transition (${target})`;
		case "apply_color_grade":
			return "Apply color grade";
		case "apply_filter_preset":
			return `Apply "${str(a.preset) ?? "?"}" filter`;
		case "set_canvas_size":
			return `Set canvas ${str(a.preset) ?? `${num(a.width)}x${num(a.height)}`}`;
		case "set_fps":
			return `Set fps ${num(a.fps) ?? "?"}`;
		case "seek_to":
			return `Seek to ${num(a.time)?.toFixed(2) ?? "?"}s`;
		case "export_project":
			return `Export project (${str(a.format) ?? "mp4"}/${str(a.quality) ?? "high"})`;
		default:
			return call.name;
	}
}
