import { getApiKey } from "@/lib/api-keys";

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

export type StockProvider = "pexels" | "pixabay" | "all";

export function getStockSearchHeaders(): Record<string, string> {
	const headers: Record<string, string> = {};
	const pexelsKey = getApiKey("pexels");
	const pixabayKey = getApiKey("pixabay");
	if (pexelsKey) headers["x-pexels-api-key"] = pexelsKey;
	if (pixabayKey) headers["x-pixabay-api-key"] = pixabayKey;
	return headers;
}

export function hasAnyStockKey(): boolean {
	return !!(getApiKey("pexels") || getApiKey("pixabay"));
}

export async function searchStockVideos({
	query,
	provider = "all",
	page = 1,
	perPage = 15,
}: {
	query: string;
	provider?: StockProvider;
	page?: number;
	perPage?: number;
}): Promise<{ results: StockVideoResult[]; errors: string[] }> {
	const params = new URLSearchParams({
		q: query,
		provider,
		page: page.toString(),
		per_page: perPage.toString(),
	});
	const response = await fetch(`/api/stock/search?${params.toString()}`, {
		headers: getStockSearchHeaders(),
	});
	const data = await response.json();
	if (!response.ok) {
		throw new Error(data?.error || `Stock search failed: ${response.status}`);
	}
	return { results: data.results ?? [], errors: data.errors ?? [] };
}
