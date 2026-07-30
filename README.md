# doc-slop

Share HTML plans via a link. No accounts, no sign-in.

You POST an HTML document, doc-slop sanitizes it, stores it in Cloudflare KV and
gives you back a public URL. The published page is HTML and CSS only — every
script, iframe, embed, image and form control is stripped on upload, and the
page is served with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`
so nothing can execute or phone home even if something slipped through.

Built as a single Cloudflare Worker with no runtime dependencies. Sanitization
uses the Workers-native [HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/),
a real streaming HTML5 parser — no regex parsing, no heavy sanitizer library.

## Endpoints

| Method | Path                | Description                                        |
| ------ | ------------------- | -------------------------------------------------- |
| `GET`  | `/`                 | Homepage with usage instructions and a paste form   |
| `POST` | `/api/plans`        | Create a plan from `text/html` or JSON              |
| `POST` | `/api/plans-form`   | Create a plan from a form-encoded `html` field      |
| `GET`  | `/p/:id`            | View the plan (top bar + content)                   |
| `GET`  | `/p/:id/download`   | Same content as a `.html` file attachment           |

### Create a plan

```bash
curl -sS -X POST "$BASE_URL/api/plans" \
  -H 'Content-Type: text/html' \
  --data-binary @plan.html
```

Or with JSON, which also lets you set the title explicitly:

```bash
curl -sS -X POST "$BASE_URL/api/plans" \
  -H 'Content-Type: application/json' \
  -d '{"html":"<h1>Q3 plan</h1>","title":"Q3 plan"}'
```

Response (`201`):

```json
{
  "id": "Ab3xY9zQ1p",
  "url": "https://doc-slop.example.workers.dev/p/Ab3xY9zQ1p",
  "downloadUrl": "https://doc-slop.example.workers.dev/p/Ab3xY9zQ1p/download"
}
```

Bodies over 1 MB are rejected with `413`. Ids are 10 random URL-safe characters
from `crypto.getRandomValues`; an existing key is never overwritten.

## What sanitization does

Removed together with their content: `script`, `iframe`, `frame`, `frameset`,
`object`, `embed`, `applet`, `img`, `picture`, `source`, `video`, `audio`,
`track`, `canvas`, `svg`, `math`, `link`, `meta`, `base`, `form`, `input`,
`button`, `select`, `textarea`, `template`, `slot`, `portal`.

Also removed: every `on*` attribute, and URL attributes (`href`, `src`, …) whose
scheme is anything other than `http`, `https`, `mailto` or `tel` — which covers
`javascript:` and `data:`. Relative URLs and fragments are kept.

Kept: all semantic and structural markup, tables, `<style>` blocks and inline
`style` attributes. The `<title>` of the uploaded document becomes the plan
title shown in the top bar.

## Local development

```bash
npm install
npm run dev
```

`wrangler dev` runs in local mode with a simulated KV namespace, so you do not
need a Cloudflare account or the real namespace id to develop or test.

## Deploy

Deploys run automatically via GitHub Actions when a GitHub release is
published (see `.github/workflows/deploy.yml`).

Setup, once per repo:

```bash
# 1. Create the KV namespace
npx wrangler kv namespace create PLANS

# 2. Paste the printed id into wrangler.jsonc, replacing "<KV_NAMESPACE_ID>"
```

`wrangler.jsonc` ships with the `<KV_NAMESPACE_ID>` placeholder; deploys fail
until it is replaced with a real namespace id.

Then add the `CLOUDFLARE_API_TOKEN` repository secret — a Cloudflare API
token created from the "Edit Cloudflare Workers" template. From then on,
publishing a GitHub release triggers the deploy.

You can still deploy manually if needed:

```bash
npx wrangler login
npx wrangler deploy
```

## Claude Code skill

`.claude/skills/share-plan/SKILL.md` teaches Claude Code to publish an HTML plan
to a doc-slop instance and hand back the link. Point it at your deployment by
setting `DOC_SLOP_BASE_URL`, or by editing
`.claude/skills/share-plan/config.json`.
