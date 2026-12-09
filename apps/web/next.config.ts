import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";
import { withContentCollections } from "@content-collections/next";

const nextConfig: NextConfig = {
	turbopack: {
		rules: {
			"*.glsl": {
				loaders: [require.resolve("raw-loader")],
				as: "*.js",
			},
		},
	},
	compiler: {
		removeConsole: process.env.NODE_ENV === "production",
	},
	reactStrictMode: true,
	productionBrowserSourceMaps: true,
	output: "standalone",
	async rewrites() {
		// Same-origin proxy to the AI backend and Ollama so the browser never
		// needs to reach docker-internal hostnames or localhost service ports.
		// Override targets with AI_BACKEND_PROXY_TARGET / OLLAMA_PROXY_TARGET.
		const aiBackend =
			process.env.AI_BACKEND_PROXY_TARGET || "http://localhost:8420";
		const ollama = process.env.OLLAMA_PROXY_TARGET || "http://localhost:11434";
		const whisper =
			process.env.WHISPER_PROXY_TARGET || "http://localhost:8421";
		const tts = process.env.TTS_PROXY_TARGET || "http://localhost:8422";
		const image = process.env.IMAGE_PROXY_TARGET || "http://localhost:8423";
		return [
			{
				source: "/api/ai/:path*",
				destination: `${aiBackend}/:path*`,
			},
			{
				source: "/api/ollama/:path*",
				destination: `${ollama}/:path*`,
			},
			{
				source: "/api/whisper/:path*",
				destination: `${whisper}/:path*`,
			},
			{
				source: "/api/tts/:path*",
				destination: `${tts}/:path*`,
			},
			{
				source: "/api/image/:path*",
				destination: `${image}/:path*`,
			},
		];
	},
	images: {
		remotePatterns: [
			{
				protocol: "https",
				hostname: "plus.unsplash.com",
			},
			{
				protocol: "https",
				hostname: "images.unsplash.com",
			},
			{
				protocol: "https",
				hostname: "images.marblecms.com",
			},
			{
				protocol: "https",
				hostname: "lh3.googleusercontent.com",
			},
			{
				protocol: "https",
				hostname: "avatars.githubusercontent.com",
			},
			{
				protocol: "https",
				hostname: "api.iconify.design",
			},
			{
				protocol: "https",
				hostname: "api.simplesvg.com",
			},
			{
				protocol: "https",
				hostname: "api.unisvg.com",
			},
			{
				protocol: "https",
				hostname: "images.pexels.com",
			},
			{
				protocol: "https",
				hostname: "cdn.pixabay.com",
			},
		],
	},
};

export default withContentCollections(withBotId(nextConfig));
