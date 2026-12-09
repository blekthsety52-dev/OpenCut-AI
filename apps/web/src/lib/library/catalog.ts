export interface SampleVideo {
	id: string;
	name: string;
	description: string;
	url: string;
	duration: number;
	width?: number;
	height?: number;
}

export interface SampleAudio {
	id: string;
	name: string;
	description: string;
	url: string;
	duration?: number;
}

/** Small clips bundled in public/samples — work fully offline. */
export const BUNDLED_SAMPLE_VIDEOS: SampleVideo[] = [
	{
		id: "testcard",
		name: "Test Card",
		description: "Color bars + tone — good for sync checks",
		url: "/samples/sample-testcard.mp4",
		duration: 5,
		width: 640,
		height: 360,
	},
	{
		id: "colorbars",
		name: "Color Bars",
		description: "RGB test pattern",
		url: "/samples/sample-colorbars.mp4",
		duration: 5,
		width: 640,
		height: 360,
	},
	{
		id: "fractal",
		name: "Fractal Zoom",
		description: "Animated mandelbrot pattern",
		url: "/samples/sample-fractal.mp4",
		duration: 6,
		width: 640,
		height: 360,
	},
];

/** Larger clips fetched on demand from Google's public sample bucket. */
const GCS = "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample";

export const CDN_SAMPLE_VIDEOS: SampleVideo[] = [
	{
		id: "forbigger-blazes",
		name: "For Bigger Blazes",
		description: "Chrome sample — flames",
		url: `${GCS}/ForBiggerBlazes.mp4`,
		duration: 15,
		width: 1280,
		height: 720,
	},
	{
		id: "forbigger-escapes",
		name: "For Bigger Escapes",
		description: "Chrome sample — travel",
		url: `${GCS}/ForBiggerEscapes.mp4`,
		duration: 15,
		width: 1280,
		height: 720,
	},
	{
		id: "forbigger-fun",
		name: "For Bigger Fun",
		description: "Chrome sample — festival",
		url: `${GCS}/ForBiggerFun.mp4`,
		duration: 60,
		width: 1280,
		height: 720,
	},
	{
		id: "forbigger-joyrides",
		name: "For Bigger Joyrides",
		description: "Chrome sample — cars",
		url: `${GCS}/ForBiggerJoyrides.mp4`,
		duration: 15,
		width: 1280,
		height: 720,
	},
	{
		id: "forbigger-meltdowns",
		name: "For Bigger Meltdowns",
		description: "Chrome sample — tech",
		url: `${GCS}/ForBiggerMeltdowns.mp4`,
		duration: 15,
		width: 1280,
		height: 720,
	},
	{
		id: "subaru",
		name: "Subaru Outback",
		description: "Car review footage",
		url: `${GCS}/SubaruOutbackOnStreetAndDirt.mp4`,
		duration: 10,
		width: 1280,
		height: 720,
	},
];

export const BUNDLED_SAMPLE_AUDIO: SampleAudio[] = [
	{
		id: "melody",
		name: "Melody Loop",
		description: "Simple synth arpeggio",
		url: "/samples/sample-melody.mp3",
		duration: 12,
	},
	{
		id: "beat",
		name: "Beat Loop",
		description: "Minimal electronic beat",
		url: "/samples/sample-beat.mp3",
		duration: 12,
	},
	{
		id: "ambient",
		name: "Ambient Pad",
		description: "Low sustained tones",
		url: "/samples/sample-ambient.mp3",
		duration: 15,
	},
];

/** Longer music beds streamed from SoundHelix on demand. */
export const CDN_SAMPLE_AUDIO: SampleAudio[] = Array.from(
	{ length: 6 },
	(_, index) => {
		const songNumber = index + 1;
		return {
			id: `soundhelix-${songNumber}`,
			name: `SoundHelix Song ${songNumber}`,
			description: "Royalty-free electronic track (~6 min, trim as needed)",
			url: `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${songNumber}.mp3`,
		};
	},
);
