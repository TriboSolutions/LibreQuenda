// The landing on Cloudflare: dist/ (the Astro build) as static assets with this Worker in front of it,
// doing what Caddy did (landing/Caddyfile, before): security and cache headers, and the Markdown copy of
// every page (<page>/index.md, src/markdown.ts) for agents and language models, announced in a Link
// header and served in place of the page to a client that asks with Accept: text/markdown.
// /_astro/* skips the Worker (run_worker_first in wrangler.jsonc): its headers are in public/_headers.

export interface Env {
	ASSETS: { fetch(request: Request): Promise<Response> };
}

const HOST = "librequenda.app";
const MARKDOWN = "text/markdown; charset=utf-8";

const SECURITY: Record<string, string> = {
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Permissions-Policy": "geolocation=(), microphone=(), camera=()",
	// .app is on the browsers' HTTPS-only list anyway; this says so for every client
	"Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
};

// Astro's hashed files never change; images, fonts and icons, a month; pages, sitemaps, robots and the
// texts for AI, an hour (changes show up quickly)
function cacheControl(path: string): string | null {
	if (path.startsWith("/_astro/")) return "public, max-age=31536000, immutable";
	if (/\.(webp|jpe?g|png|svg|ico|avif|woff2)$/i.test(path)) return "public, max-age=2592000";
	if (/(\/|\.html|\.xml|\.txt|\.md|\.webmanifest)$/.test(path)) return "public, max-age=3600";
	return null;
}

const redirect = (to: string) => new Response(null, { status: 301, headers: { Location: to } });

const isPage = (path: string) => path.endsWith("/");
const markdownPath = (path: string) => `${path}index.md`;

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		const path = url.pathname;
		if (url.hostname === `www.${HOST}`) return redirect(`https://${HOST}${path}${url.search}`);

		let res = await env.ASSETS.fetch(request);
		// /instalar -> /instalar/: Cloudflare redirects with a 307 (temporary); for search engines it is permanent
		if (res.status === 307) return redirect(res.headers.get("Location")!);

		let markdown = false;
		if (isPage(path) && res.ok) {
			const md = await env.ASSETS.fetch(new Request(new URL(markdownPath(path), url.origin), { method: "HEAD" }));
			if (md.ok) {
				markdown = /text\/markdown/.test(request.headers.get("Accept") ?? "");
				if (markdown) res = await env.ASSETS.fetch(new Request(new URL(markdownPath(path), url.origin), request));
				res = new Response(res.body, res);
				res.headers.set("Link", `<${markdownPath(path)}>; rel="alternate"; type="text/markdown"`);
				res.headers.set("Vary", "Accept");
			}
		}

		const out = new Response(res.body, res);
		for (const [name, value] of Object.entries(SECURITY)) out.headers.set(name, value);
		out.headers.delete("Server");
		const cache = cacheControl(path);
		if (cache && out.status < 400) out.headers.set("Cache-Control", cache);

		if (markdown || path.endsWith(".md")) out.headers.set("Content-Type", MARKDOWN);
		// the .md files are copies of the pages: Google must index the HTML page instead
		// (/en/instalar/index.md -> /en/instalar/), or it reports them as duplicates
		const mdFile = path.match(/^(.*\/)index\.md$/);
		if (mdFile) out.headers.set("Link", `<https://${HOST}${mdFile[1]}>; rel="canonical"`);
		// llms.txt and llms-full.txt are for AI assistants, not for search results; nor are test hosts
		// (*.workers.dev and the preview URL of each branch)
		if (path === "/llms.txt" || path === "/llms-full.txt" || url.hostname !== HOST) out.headers.set("X-Robots-Tag", "noindex");
		return out;
	},
};
