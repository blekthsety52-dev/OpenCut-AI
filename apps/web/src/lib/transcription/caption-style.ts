import type { ElementAnimations } from "@/types/animation";
import type { TextBackground, TextElement } from "@/types/timeline";
import type {
	SubtitleAnimation,
	SubtitlePosition,
	SubtitleStyle,
} from "@/components/editor/ai/subtitle-style-editor";

/**
 * Map a SubtitleStyle (UI-level, px-ish units) onto TextElement fields.
 *
 * fontSize on TextElement is a relative unit: rendered px =
 * fontSize * (canvasHeight / 90). We treat style.fontSize as "pixels at
 * 1080p reference" and anchor it so 32 -> element fontSize 4 (the same
 * scale the existing caption generator uses).
 */
const FONT_SIZE_ANCHOR = 8; // element units per style px*? -> px/8

export function styleFontSizeToElement(styleFontSize: number): number {
	return Math.min(12, Math.max(0.5, styleFontSize / FONT_SIZE_ANCHOR));
}

const POSITION_Y_RATIO: Record<SubtitlePosition, number> = {
	top: -0.34,
	center: 0,
	bottom: 0.36,
};

export function stylePositionToYOffset(
	position: SubtitlePosition,
	canvasHeight: number,
): number {
	return POSITION_Y_RATIO[position] * canvasHeight;
}

function hexWithAlpha(hex: string, alpha: number): string {
	const clean = hex.replace("#", "");
	const r = clean.slice(0, 2);
	const g = clean.slice(2, 4);
	const b = clean.slice(4, 6);
	const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
		.toString(16)
		.padStart(2, "0");
	return `#${r}${g}${b}${a}`;
}

export function styleToElementProps({
	style,
	canvasHeight,
	extraYOffset = 0,
}: {
	style: SubtitleStyle;
	canvasHeight: number;
	extraYOffset?: number;
}): Pick<
	TextElement,
	| "fontSize"
	| "fontFamily"
	| "fontWeight"
	| "color"
	| "highlightColor"
	| "wordPopScale"
	| "outlineColor"
	| "outlineWidth"
	| "background"
	| "letterSpacing"
	| "transform"
> {
	const isKaraoke = style.animation === "karaoke";
	const bgEnabled =
		style.backgroundOpacity > 0 && style.backgroundColor !== "transparent";

	const background: TextBackground = {
		enabled: bgEnabled,
		color: bgEnabled
			? hexWithAlpha(style.backgroundColor, style.backgroundOpacity)
			: "transparent",
		cornerRadius: 6,
		paddingX: 14,
		paddingY: 8,
		offsetX: 0,
		offsetY: 0,
	};

	return {
		fontSize: styleFontSizeToElement(style.fontSize),
		fontFamily: style.fontFamily,
		fontWeight: "bold",
		// Karaoke swaps the roles: unspoken words stay neutral, spoken words
		// take the preset's accent color.
		color: isKaraoke ? "#FFFFFF" : style.textColor,
		highlightColor: isKaraoke ? style.textColor : "#FACC15",
		wordPopScale: isKaraoke || style.animation === "bounce" ? 1.2 : 1,
		outlineColor:
			style.outlineWidth > 0 && style.outlineColor !== "transparent"
				? style.outlineColor
				: undefined,
		outlineWidth: style.outlineWidth > 0 ? style.outlineWidth : undefined,
		background,
		letterSpacing: style.animation === "bounce" ? 0.5 : 0,
		transform: {
			scale: 1,
			position: {
				x: 0,
				y: stylePositionToYOffset(style.position, canvasHeight) + extraYOffset,
			},
			rotate: 0,
		},
	};
}

const FADE_IN_SECONDS = 0.3;
const SLIDE_DISTANCE = 48;

/**
 * Build an entrance animation for a caption element. Keyframe times are
 * relative to the element's own start.
 */
export function buildCaptionAnimation({
	style,
	baseY,
	elementId,
}: {
	style: SubtitleStyle;
	baseY: number;
	elementId: number | string;
}): ElementAnimations | undefined {
	const id = `cap-${elementId}`;
	const animation: SubtitleAnimation = style.animation;

	const opacityIn = {
		valueKind: "number" as const,
		keyframes: [
			{ id: `${id}-o0`, time: 0, value: 0, interpolation: "linear" as const },
			{
				id: `${id}-o1`,
				time: FADE_IN_SECONDS,
				value: 1,
				interpolation: "linear" as const,
			},
		],
	};

	switch (animation) {
		case "none":
			return undefined;
		case "fade":
			return { channels: { opacity: opacityIn } };
		case "typewriter":
			// Per-character reveal isn't supported by the text renderer; fade is
			// the closest available approximation.
			return { channels: { opacity: opacityIn } };
		case "slide":
			return {
				channels: {
					"transform.position.y": {
						valueKind: "number",
						keyframes: [
							{
								id: `${id}-y0`,
								time: 0,
								value: baseY + SLIDE_DISTANCE,
								interpolation: "linear",
							},
							{
								id: `${id}-y1`,
								time: FADE_IN_SECONDS,
								value: baseY,
								interpolation: "linear",
							},
						],
					},
					opacity: opacityIn,
				},
			};
		case "bounce":
			return {
				channels: {
					"transform.scale": {
						valueKind: "number",
						keyframes: [
							{ id: `${id}-s0`, time: 0, value: 0.5, interpolation: "linear" },
							{
								id: `${id}-s1`,
								time: 0.14,
								value: 1.18,
								interpolation: "linear",
							},
							{ id: `${id}-s2`, time: 0.3, value: 1, interpolation: "linear" },
						],
					},
					opacity: opacityIn,
				},
			};
		case "karaoke":
			// Word-by-word highlighting comes from wordTimings; just fade in.
			return { channels: { opacity: opacityIn } };
		default:
			return undefined;
	}
}
