# The landing's Worker

A Cloudflare Worker, `librequenda`, in Tribo Solutions' account (`tribo2`), publishes
[librequenda.app](https://librequenda.app):

- `../dist/` (the Astro build) is served as static assets. What Caddy did on the server, `index.ts` does
  now: the security and cache headers, `www` to `librequenda.app`, and the Markdown copy of each page
  (`<page>/index.md`, from `src/markdown.ts`), announced in a `Link` header and served in place of the
  page to a client that asks for it with `Accept: text/markdown`.
- `/_astro/*` skips the Worker (`run_worker_first` in `../wrangler.jsonc`); its headers are in
  `public/_headers`.

The landing is the project's website, not part of an installation: `docker-compose.yaml` does not run it,
and there is no landing image any more.

## Development

```sh
pnpm test                               # Vitest, with the assets mocked
pnpm typecheck:worker
pnpm build && pnpm exec wrangler dev    # the site with its Worker, locally
```

## Deploys

Cloudflare **Workers Builds** is connected to `TriboSolutions/LibreQuenda`:

| Setting | Value |
| :-- | :-- |
| Root directory | `landing` |
| Production branch | `main` |
| Build watch paths | include `landing/*` and `docs/screenshots/*` |
| Build command | `pnpm run build:cf` (fetches the git history for the sitemap dates, then builds) |
| Deploy command | `pnpm run deploy` (`wrangler deploy`, then the IndexNow ping) |
| Non-production branches | `npx wrangler versions upload` (a preview URL, marked `noindex`) |

GitHub Actions (the `landing` job in `.github/workflows/ci.yml`) only builds, tests and checks the deploy
with `wrangler deploy --dry-run`; it never deploys.

## One-time setup

1. **Workers Builds:** Workers & Pages › Create › Import a repository › `TriboSolutions/LibreQuenda`, with
   the settings above.
2. **Domain:** add `librequenda.app` to the account (Cloudflare imports the DNS records: check they are all
   there, mail included), change the nameservers at Hostinger to Cloudflare's, and set SSL/TLS to
   **Full (strict)** (the other names still go to the AWS server, which has its own certificates).
3. Once the zone is active: delete the zone's `librequenda.app` and `www` records (a Custom Domain will not
   take a name that already has one), then deploy with `routes` in `../wrangler.jsonc`; Cloudflare adds
   proxied records for both names. Check the site and `curl -H 'Accept: text/markdown' https://librequenda.app/`.
4. **SEO:** turn off "Block AI bots" / AI Crawl Control on the zone (new zones have it on, and it would
   override `robots.txt`).
5. Stop the landing container on the AWS server.
