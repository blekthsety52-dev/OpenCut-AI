import { type NextRequest, NextResponse } from "next/server";

const MAX_BYTES = 300 * 1024 * 1024; // 300 MB
const ALLOWED_HOSTS = new Set([
	"commondatastorage.googleapis.com",
	"storage.googleapis.com",
	"videos.pexels.com",
	"cdn.pixabay.com",
	"www.soundhelix.com",
	"samplelib.com",
	"files.freemusicarchive.org",
]);

/**
 * GET /api/proxy-media?url=<encoded-url>
 * Streams a remote media file server-side. Used as a CORS fallback when a
 * CDN doesn't send Access-Control-Allow-Origin for direct browser fetches.
 */
export async function GET(request: NextRequest) {
	const urlParam = new URL(request.url).searchParams.get("url");
	if (!urlParam) {
		return NextResponse.json(
			{ error: "Missing url parameter" },
			{ status: 400 },
		);
	}

	let target: URL;
	try {
		target = new URL(urlParam);
	} catch {
		return NextResponse.json({ error: "Invalid url" }, { status: 400 });
	}

	if (target.protocol !== "https:" && target.protocol !== "http:") {
		return NextResponse.json(
			{ error: "Unsupported protocol" },
			{ status: 400 },
		);
	}
	if (!ALLOWED_HOSTS.has(target.hostname)) {
		return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
	}

	try {
		const upstream = await fetch(target.toString(), {
			headers: { "User-Agent": "OpenCutAI/1.0" },
			redirect: "follow",
		});
		if (!upstream.ok || !upstream.body) {
			return NextResponse.json(
				{ error: `Upstream error: ${upstream.status}` },
				{ status: upstream.status },
			);
		}

		const contentLength = Number(upstream.headers.get("content-length") ?? 0);
		if (contentLength > MAX_BYTES) {
			return NextResponse.json({ error: "File too large" }, { status: 413 });
		}

		return new NextResponse(upstream.body, {
			status: 200,
			headers: {
				"Content-Type":
					upstream.headers.get("content-type") ?? "application/octet-stream",
				"Cache-Control": "public, max-age=3600",
			},
		});
	} catch (error) {
		console.error("Proxy media error:", error);
		return NextResponse.json({ error: "Proxy fetch failed" }, { status: 502 });
	}
}
