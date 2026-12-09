"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
	hasAnyStockKey,
	searchStockVideos,
	type StockProvider,
	type StockVideoResult,
} from "@/lib/library/stock-api";
import { importRemoteVideoToTimeline } from "@/lib/library/media-import";
import { useAssetsPanelStore } from "@/stores/assets-panel-store";
import { cn } from "@/utils/ui";
import {
	AiBrain01Icon,
	Key01Icon,
	PlayIcon,
	PlusSignIcon,
	Search01Icon,
	Video01Icon,
	VideoReplayIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

const CATEGORY_CHIPS = [
	"nature",
	"city",
	"ocean",
	"forest",
	"technology",
	"people",
	"food",
	"travel",
	"abstract",
	"sports",
];

const PROVIDER_TABS: { key: StockProvider; label: string }[] = [
	{ key: "all", label: "All" },
	{ key: "pexels", label: "Pexels" },
	{ key: "pixabay", label: "Pixabay" },
];

function StockCard({ result }: { result: StockVideoResult }) {
	const [isImporting, setIsImporting] = useState(false);

	const handleAdd = async () => {
		setIsImporting(true);
		try {
			await importRemoteVideoToTimeline({
				url: result.downloadUrl,
				name: result.name,
			});
		} finally {
			setIsImporting(false);
		}
	};

	return (
		<div className="group relative">
			<div className="bg-accent relative aspect-video w-full overflow-hidden rounded-sm">
				{result.posterUrl ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img
						src={result.posterUrl}
						alt={result.name}
						className="size-full object-cover"
						loading="lazy"
					/>
				) : (
					<div className="text-muted-foreground flex size-full items-center justify-center">
						<HugeiconsIcon icon={Video01Icon} className="size-8" />
					</div>
				)}
				<div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
					<Button
						variant="secondary"
						size="icon"
						className="size-8 opacity-0 transition-opacity group-hover:opacity-100"
						onClick={handleAdd}
						disabled={isImporting}
						title="Download & add to timeline"
					>
						<HugeiconsIcon icon={PlusSignIcon} className="size-4" />
					</Button>
				</div>
				<div className="absolute bottom-1.5 left-1.5 flex gap-1">
					{result.duration ? (
						<span className="bg-background/80 rounded px-1 py-0.5 text-[10px]">
							{Math.round(result.duration)}s
						</span>
					) : null}
					<span className="bg-background/80 rounded px-1 py-0.5 text-[10px] capitalize">
						{result.provider}
					</span>
				</div>
			</div>
			<p
				className="text-muted-foreground mt-1 truncate text-[0.7rem]"
				title={result.name}
			>
				{result.name}
			</p>
		</div>
	);
}

export function LibraryStockView() {
	const setActiveTab = useAssetsPanelStore((state) => state.setActiveTab);
	const [query, setQuery] = useState("");
	const [provider, setProvider] = useState<StockProvider>("all");
	const [results, setResults] = useState<StockVideoResult[]>([]);
	const [isSearching, setIsSearching] = useState(false);
	const [hasSearched, setHasSearched] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const runSearch = useCallback(
		async ({ searchQuery, searchProvider }: { searchQuery: string; searchProvider: StockProvider }) => {
			setIsSearching(true);
			setError(null);
			try {
				const { results: found } = await searchStockVideos({
					query: searchQuery,
					provider: searchProvider,
				});
				setResults(found);
				setHasSearched(true);
				if (found.length === 0) {
					toast.info("No stock footage found — try different keywords");
				}
			} catch (err) {
				const message =
					err instanceof Error ? err.message : "Stock search failed";
				setError(message);
				setResults([]);
				setHasSearched(true);
			} finally {
				setIsSearching(false);
			}
		},
		[],
	);

	const handleSearch = () => {
		void runSearch({ searchQuery: query, searchProvider: provider });
	};

	const handleChip = (chip: string) => {
		setQuery(chip);
		void runSearch({ searchQuery: chip, searchProvider: provider });
	};

	const handleSurprise = () => {
		const chip =
			CATEGORY_CHIPS[Math.floor(Math.random() * CATEGORY_CHIPS.length)];
		setQuery(chip);
		void runSearch({ searchQuery: chip, searchProvider: provider });
	};

	const keysConfigured = hasAnyStockKey();

	return (
		<PanelView title="Stock Footage" hideHeader>
			<div className="flex h-full flex-col">
				{/* Prompt / generator bar */}
				<div className="shrink-0 border-b p-2">
					<div className="flex items-center gap-1.5">
						<HugeiconsIcon
							icon={AiBrain01Icon}
							className="text-muted-foreground size-4 shrink-0"
						/>
						<Input
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === "Enter") handleSearch();
							}}
							placeholder="Describe the footage you need…"
							className="h-8 flex-1 text-xs"
						/>
						<Button
							variant="secondary"
							size="icon"
							className="size-8 shrink-0"
							onClick={handleSurprise}
							title="Surprise me"
						>
							<HugeiconsIcon icon={Video01Icon} className="size-4" />
						</Button>
						<Button
							variant="secondary"
							size="icon"
							className="size-8 shrink-0"
							onClick={handleSearch}
							disabled={isSearching}
							title="Search stock footage"
						>
							<HugeiconsIcon icon={Search01Icon} className="size-4" />
						</Button>
					</div>

					{/* Provider tabs */}
					<div className="mt-2 flex border-b">
						{PROVIDER_TABS.map((tab) => (
							<button
								key={tab.key}
								type="button"
								onClick={() => {
									setProvider(tab.key);
									if (query.trim()) {
										void runSearch({
											searchQuery: query,
											searchProvider: tab.key,
										});
									}
								}}
								className={cn(
									"flex-1 px-2 py-1.5 text-[11px] font-medium transition-colors border-b-2",
									provider === tab.key
										? "border-primary text-foreground"
										: "border-transparent text-muted-foreground hover:text-foreground",
								)}
							>
								{tab.label}
							</button>
						))}
					</div>

					{/* Category chips */}
					<div className="mt-2 flex flex-wrap gap-1">
						{CATEGORY_CHIPS.map((chip) => (
							<button
								key={chip}
								type="button"
								onClick={() => handleChip(chip)}
								className={cn(
									"rounded-full px-2 py-0.5 text-[10px] transition-colors",
									query === chip
										? "bg-primary/20 text-foreground"
										: "bg-muted/60 text-muted-foreground hover:bg-primary/20 hover:text-foreground",
								)}
							>
								{chip}
							</button>
						))}
					</div>
				</div>

				<ScrollArea className="flex-1">
					<div className="flex flex-col gap-2 p-2">
						{!keysConfigured && (
							<div className="flex items-start gap-2 rounded-md border border-dashed p-3">
								<HugeiconsIcon
									icon={Key01Icon}
									className="text-muted-foreground mt-0.5 size-4 shrink-0"
								/>
								<div className="text-xs">
									<p className="font-medium">API keys needed for stock search</p>
									<p className="text-muted-foreground mt-0.5">
										Add free Pexels/Pixabay keys in Settings → API Keys, or set{" "}
										<code className="font-mono">PEXELS_API_KEY</code> /{" "}
										<code className="font-mono">PIXABAY_API_KEY</code> env vars.
									</p>
									<Button
										variant="outline"
										size="sm"
										className="mt-2 h-7 text-xs"
										onClick={() => setActiveTab("settings")}
									>
										Open Settings
									</Button>
								</div>
							</div>
						)}

						{error && (
							<p className="text-destructive px-1 text-xs">{error}</p>
						)}

						{isSearching && (
							<div className="text-muted-foreground flex items-center justify-center py-8 text-xs">
								Searching stock footage…
							</div>
						)}

						{!isSearching && hasSearched && results.length === 0 && !error && (
							<div className="flex flex-col items-center gap-2 py-8 text-center">
								<HugeiconsIcon
									icon={Video01Icon}
									className="text-muted-foreground/50 size-8"
								/>
								<p className="text-muted-foreground text-xs">
									No footage found. Try broader keywords.
								</p>
							</div>
						)}

						{!isSearching && results.length > 0 && (
							<div className="grid grid-cols-2 gap-2">
								{results.map((result) => (
									<StockCard key={result.id} result={result} />
								))}
							</div>
						)}

						{!hasSearched && !isSearching && (
							<div className="flex flex-col items-center gap-2 py-8 text-center">
								<HugeiconsIcon
									icon={PlayIcon}
									className="text-muted-foreground/50 size-8"
								/>
								<p className="text-muted-foreground px-4 text-xs">
									Describe the shot you need — e.g. “aerial city sunset” —
									and we'll search Pexels & Pixabay for matching footage.
								</p>
								<Button
									variant="outline"
									size="sm"
									className="mt-1 h-7 text-xs"
									onClick={() => setActiveTab("videogen")}
								>
									<HugeiconsIcon
										icon={VideoReplayIcon}
										className="mr-1.5 size-3.5"
									/>
									Need AI-generated instead?
								</Button>
							</div>
						)}
					</div>
				</ScrollArea>
			</div>
		</PanelView>
	);
}
