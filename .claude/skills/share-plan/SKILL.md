---
name: share-plan
description: Upload an HTML plan to doc-slop and return a shareable public link. Use when the user asks to share/publish an HTML plan.
---

# Share an HTML plan via doc-slop

Publishes an HTML document to a doc-slop instance and returns the public link.

## Steps

### 1. Determine the HTML to publish

- If the user gave a file path, use that file directly.
- Otherwise, write the HTML the user wants shared to a temporary file (for
  example `/tmp/plan-$(date +%s).html`). A plain HTML document is enough — the
  server strips scripts, iframes, images, media and form controls on upload, so
  do not bother including them. `<style>` blocks and inline `style` attributes
  are preserved, so style the plan with CSS freely.
- Give the document a `<title>`; doc-slop uses it as the plan title in the
  viewer's top bar.

### 2. Resolve the base URL

Use `$DOC_SLOP_BASE_URL` if it is set. Otherwise read `baseUrl` from
`.claude/skills/share-plan/config.json` next to this file:

```bash
BASE="${DOC_SLOP_BASE_URL:-$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["baseUrl"])' .claude/skills/share-plan/config.json)}"
```

### 3. Upload

```bash
curl -sS -X POST "$BASE/api/plans" \
  -H 'Content-Type: text/html' \
  --data-binary @plan.html
```

The response is JSON:

```json
{ "id": "...", "url": "...", "downloadUrl": "..." }
```

Plans larger than 1 MB are rejected with HTTP 413.

### 4. Report back

Give the user the `url` (the shareable link) and the `downloadUrl` (direct
`.html` download). Do not paste the whole JSON response.

If the upload fails to connect, the instance is probably not running — tell the
user to start it with `npm run dev` for local use, or to set
`DOC_SLOP_BASE_URL` / update `config.json` to point at their deployment.
