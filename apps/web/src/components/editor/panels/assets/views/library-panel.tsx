"use client";

import { SubTabView } from "./sub-tab-view";
import { LibraryAudioView } from "./library-audio";
import { LibrarySamplesView } from "./library-samples";
import { LibraryStockView } from "./library-stock";

export function LibraryPanel() {
	return (
		<SubTabView
			tabs={[
				{ key: "clips", label: "Clips", content: <LibrarySamplesView /> },
				{ key: "audio", label: "Audio", content: <LibraryAudioView /> },
				{ key: "stock", label: "Stock", content: <LibraryStockView /> },
			]}
		/>
	);
}
