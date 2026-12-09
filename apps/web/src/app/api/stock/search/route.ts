import { webEnv } from "@opencut-ai/env/web";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";

const searchParamsSchema = z.object({
	q: z.string().max(500, "Query too long").default(""),
	provider: z.enum(["pexels", "pixabay", "all"]).default("all"),
	page: z.coerce.number().int().min(1).max(100).default(1),
	per_page: z.coerce.number().int().min(1).max(30).default(15),
});

const pexelsVideoFileSchema = z.object({
	id: z.number(),
	quality: z.string().optional(),
	file_type: z.string().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	link: z.string().optional(),
});

const pexelsVideoSchema = z.object({
	id: z.number(),
	image: z.string().optional(),
	duration: z.number().optional(),
	video_files: z.array(pexelsVideoFileSchema).default([]),
});

const pexelsResponseSchema = z.object({
	videos: z.array(pexelsVideoSchema).default([]),
});

const pixabayVariantSchema = z.object({
	url: z.string().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	thumbnail: z.string().optional(),
});

const pixabayHitSchema = z.object({
	id: z.number(),
	duration: z.number().optional(),
	tags: z.string().optional(),
	videos: z
		.object({
			large: pixabayVariantSchema.optional(),
			medium: pixabayVariantSchema.optional(),
			small: pixabayVariantSchema.optional(),
			tiny: pixabayVariantSchema.optional(),
		})
		.passthrough()
		.optional(),
});

const pixabayResponseSchema = z.object({
	hits: z.array(pixabayHitSchema).default([]),
	totalHits: z.number().optional(),
});

export interface StockVideoResult {
	id: string;
	provider: "pexels" | "pixabay";
	name: string;
	posterUrl?: string;
	duration?: number;
	downloadUrl: string;
	width?: number;
	height?: number;
	tags?: string;
}

function pickPexelsFile({
	files,
}: {
	files: z.infer<typeof pexelsVideoFileSchema>[];
}): z.infer<typeof pexelsVideoFileSchema> | undefined {
	const mp4s = files.filter(
		(file) => file.file_type === "video/mp4" && file.link,
	);
	if (mp4s.length === 0) return files.find((file) => file.link);
	// prefer ~720p-1080p width for a good quality/size balance
	return (
		mp4s.reduce((best, file) => {
			const bestDelta = Math.abs((best.width ?? 0) - 1280);
			const fileDelta = Math.abs((file.width ?? 0) - 1280);
			return fileDelta < bestDelta ? file : best;
		}) ?? mp4s[0]
	);
}

async function searchPexels({
	query,
	page,
	perPage,
	apiKey,
}: {
	query: string;
	page: number;
	perPage: number;
	apiKey: string;
}): Promise<StockVideoResult[]> {
	const params = new URLSearchParams({
		query,
		page: page.toString(),
		per_page: perPage.toString(),
		orientation: "landscape",
	});
	const response = await fetch(
		`https://api.pexels.com/videos/search?${params.toString()}`,
		{ headers: { Authorization: apiKey } },
	);
	if (!response.ok) {
		throw new Error(`Pexels API error: ${response.status}`);
	}
	const parsed = pexelsResponseSchema.safeParse(await response.json());
	if (!parsed.success) return [];

	return parsed.data.videos
		.map((video): StockVideoResult | null => {
			const file = pickPexelsFile({ files: video.video_files });
			if (!file?.link) return null;
			return {
				id: `pexels-${video.id}`,
				provider: "pexels" as const,
				name: query ? `${query} footage` : "Pexels video",
				posterUrl: video.image,
				duration: video.duration,
				downloadUrl: file.link,
				width: file.width,
				height: file.height,
			};
		})
		.filter((result): result is StockVideoResult => result !== null);
}

async function searchPixabay({
	query,
	page,
	perPage,
	apiKey,
}: {
	query: string;
	page: number;
	perPage: number;
	apiKey: string;
}): Promise<StockVideoResult[]> {
	const params = new URLSearchParams({
		key: apiKey,
		q: query,
		page: page.toString(),
		per_page: perPage.toString(),
	});
	const response = await fetch(
		`https://pixabay.com/api/videos/?${params.toString()}`,
	);
	if (!response.ok) {
		throw new Error(`Pixabay API error: ${response.status}`);
	}
	const parsed = pixabayResponseSchema.safeParse(await response.json());
	if (!parsed.success) return [];

	return parsed.data.hits
		.map((hit): StockVideoResult | null => {
			const variant =
				hit.videos?.medium ?? hit.videos?.small ?? hit.videos?.large;
			if (!variant?.url) return null;
			return {
				id: `pixabay-${hit.id}`,
				provider: "pixabay" as const,
				name: query ? `${query} footage` : "Pixabay video",
				posterUrl: variant.thumbnail,
				duration: hit.duration,
				downloadUrl: variant.url,
				width: variant.width,
				height: variant.height,
				tags: hit.tags,
			};
		})
		.filter((result): result is StockVideoResult => result !== null);
}

export async function GET(request: NextRequest) {
	try {
		const { limited } = await checkRateLimit({ request });
		if (limited) {
			return NextResponse.json({ error: "Too many requests" }, { status: 429 });
		}

		const { searchParams } = new URL(request.url);
		const validationResult = searchParamsSchema.safeParse({
			q: searchParams.get("q") || undefined,
			provider: searchParams.get("provider") || undefined,
			page: searchParams.get("page") || undefined,
			per_page: searchParams.get("per_page") || undefined,
		});

		if (!validationResult.success) {
			return NextResponse.json(
				{
					error: "Invalid parameters",
					details: validationResult.error.flatten().fieldErrors,
				},
				{ status: 400 },
			);
		}

		const {
			q: query,
			provider,
			page,
			per_page: perPage,
		} = validationResult.data;

		const pexelsKey =
			request.headers.get("x-pexels-api-key") || webEnv.PEXELS_API_KEY;
		const pixabayKey =
			request.headers.get("x-pixabay-api-key") || webEnv.PIXABAY_API_KEY;

		const searchTerm = query.trim() || "nature";
		const results: StockVideoResult[] = [];
		const errors: string[] = [];

		if (provider === "pexels" || provider === "all") {
			if (pexelsKey) {
				try {
					results.push(
						...(await searchPexels({
							query: searchTerm,
							page,
							perPage,
							apiKey: pexelsKey,
						})),
					);
				} catch (error) {
					errors.push(
						error instanceof Error ? error.message : "Pexels search failed",
					);
				}
			} else if (provider === "pexels") {
				return NextResponse.json(
					{
						error: "Pexels API key not configured",
						message:
							"Set your Pexels API key in Settings > API Keys, or add PEXELS_API_KEY to your .env file.",
					},
					{ status: 401 },
				);
			}
		}

		if (provider === "pixabay" || provider === "all") {
			if (pixabayKey) {
				try {
					results.push(
						...(await searchPixabay({
							query: searchTerm,
							page,
							perPage,
							apiKey: pixabayKey,
						})),
					);
				} catch (error) {
					errors.push(
						error instanceof Error ? error.message : "Pixabay search failed",
					);
				}
			} else if (provider === "pixabay") {
				return NextResponse.json(
					{
						error: "Pixabay API key not configured",
						message:
							"Set your Pixabay API key in Settings > API Keys, or add PIXABAY_API_KEY to your .env file.",
					},
					{ status: 401 },
				);
			}
		}

		if (results.length === 0 && errors.length > 0) {
			return NextResponse.json({ error: errors.join("; ") }, { status: 502 });
		}

		return NextResponse.json({ results, errors });
	} catch (error) {
		console.error("Stock search error:", error);
		return NextResponse.json({ error: "Stock search failed" }, { status: 500 });
	}
}
