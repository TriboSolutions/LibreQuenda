import { describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./index";

const SITE = "https://librequenda.app";

// a stand-in for dist/: path -> [body, Content-Type]
const FILES: Record<string, [string, string]> = {
	"/": ["<h1>LibreQuenda</h1>", "text/html"],
	"/index.md": ["# LibreQuenda", "text/markdown"],
	"/en/instalar/": ["<h1>Install</h1>", "text/html"],
	"/en/instalar/index.md": ["# Install", "text/markdown"],
	"/404.html": ["<h1>404</h1>", "text/html"],
	"/llms.txt": ["# llms", "text/plain"],
	"/og.jpg": ["jpg", "image/jpeg"],
};

const assets = { fetch: vi.fn(async (req: Request) => {
	const path = new URL(req.url).pathname;
	if (path === "/instalar") return new Response(null, { status: 307, headers: { Location: "/instalar/" } });
	const file = FILES[path];
	if (!file) return new Response("<h1>404</h1>", { status: 404, headers: { "Content-Type": "text/html" } });
	return new Response(req.method === "HEAD" ? null : file[0], { headers: { "Content-Type": file[1] } });
}) };
const env = { ASSETS: assets } as Env;
const go = (path: string, init: RequestInit = {}, host = SITE) => worker.fetch(new Request(host + path, init), env);

describe("landing worker", () => {
	it("serves a page with the security and cache headers, and links its Markdown copy", async () => {
		const r = await go("/en/instalar/");
		expect(await r.text()).toBe("<h1>Install</h1>");
		expect(r.headers.get("Link")).toBe('</en/instalar/index.md>; rel="alternate"; type="text/markdown"');
		expect(r.headers.get("Vary")).toBe("Accept");
		expect(r.headers.get("X-Frame-Options")).toBe("DENY");
		expect(r.headers.get("Strict-Transport-Security")).toContain("preload");
		expect(r.headers.get("Cache-Control")).toBe("public, max-age=3600");
		expect(r.headers.get("X-Robots-Tag")).toBeNull();
	});

	it("answers Accept: text/markdown with the Markdown copy at the page's URL", async () => {
		for (const [path, body] of [["/", "# LibreQuenda"], ["/en/instalar/", "# Install"]]) {
			const r = await go(path!, { headers: { Accept: "text/markdown" } });
			expect(r.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
			expect(await r.text()).toBe(body);
		}
	});

	it("gives the .md copies the HTML page as canonical", async () => {
		const r = await go("/en/instalar/index.md");
		expect(r.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
		expect(r.headers.get("Link")).toBe(`<${SITE}/en/instalar/>; rel="canonical"`);
	});

	it("redirects the trailing slash and www permanently", async () => {
		const r = await go("/instalar");
		expect([r.status, r.headers.get("Location")]).toEqual([301, "/instalar/"]);
		const w = await go("/en/?x=1", {}, "https://www.librequenda.app");
		expect([w.status, w.headers.get("Location")]).toEqual([301, `${SITE}/en/?x=1`]);
	});

	it("keeps llms.txt and test hosts out of search results", async () => {
		expect((await go("/llms.txt")).headers.get("X-Robots-Tag")).toBe("noindex");
		expect((await go("/", {}, "https://librequenda-landing.tribo.workers.dev")).headers.get("X-Robots-Tag")).toBe("noindex");
	});

	it("caches images for a month and does not cache a 404", async () => {
		expect((await go("/og.jpg")).headers.get("Cache-Control")).toBe("public, max-age=2592000");
		const r = await go("/missing/");
		expect(r.status).toBe(404);
		expect(r.headers.get("Cache-Control")).toBeNull();
		expect(r.headers.get("Link")).toBeNull();
	});
});
