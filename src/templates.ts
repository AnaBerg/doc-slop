/**
 * HTML templates. Everything here is pure HTML + CSS on purpose: the viewer
 * pages must contain no JavaScript at all, and the CSP we serve them with would
 * block it anyway.
 */

/** Escapes text for interpolation into HTML markup. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_STYLES = `
  :root {
    color-scheme: light dark;
    --bg: #ffffff;
    --fg: #16181d;
    --muted: #6b7280;
    --border: #e5e7eb;
    --surface: #fafafa;
    --accent: #2563eb;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #16181d;
      --fg: #e8eaed;
      --muted: #9aa1ad;
      --border: #2c3038;
      --surface: #1c1f26;
      --accent: #7aa2f7;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--fg);
    font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  a { color: var(--accent); }
`;

const TOPBAR_STYLES = `
  .ds-topbar {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.7rem 1.25rem;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .ds-topbar__title {
    font-size: 0.95rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ds-topbar__id {
    margin-left: 0.5rem;
    font-weight: 400;
    color: var(--muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.8rem;
  }
  .ds-topbar__action {
    flex: none;
    font-size: 0.85rem;
    text-decoration: none;
    padding: 0.35rem 0.8rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--bg);
  }
  .ds-topbar__action:hover { border-color: var(--accent); }
  .ds-content { padding: 1.5rem 1.25rem 4rem; max-width: 60rem; margin: 0 auto; }
`;

function documentShell(title: string, extraStyles: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${BASE_STYLES}${extraStyles}</style>
</head>
<body>
${body}
</body>
</html>`;
}

/** Viewer page: top bar + the sanitized plan. */
export function viewerPage(id: string, title: string, sanitizedHtml: string): string {
  const heading = title || 'Shared plan';
  return documentShell(
    heading,
    TOPBAR_STYLES,
    `<header class="ds-topbar">
  <div class="ds-topbar__title">${escapeHtml(heading)}<span class="ds-topbar__id">${escapeHtml(id)}</span></div>
  <a class="ds-topbar__action" href="/p/${encodeURIComponent(id)}/download">Download HTML</a>
</header>
<main class="ds-content">
${sanitizedHtml}
</main>`,
  );
}

/** Standalone page used for the download endpoint (no top bar, no links). */
export function downloadPage(title: string, sanitizedHtml: string): string {
  return documentShell(title || 'Shared plan', '\n  .ds-content { padding: 1.5rem 1.25rem 4rem; max-width: 60rem; margin: 0 auto; }\n', `<main class="ds-content">
${sanitizedHtml}
</main>`);
}

const MESSAGE_STYLES = `
  .ds-page { max-width: 46rem; margin: 0 auto; padding: 3rem 1.25rem 5rem; }
  h1 { font-size: 1.7rem; margin: 0 0 0.5rem; }
  h2 { font-size: 1.05rem; margin: 2.5rem 0 0.6rem; }
  p { color: var(--muted); }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85rem; }
  pre {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 0.9rem 1rem;
    overflow-x: auto;
  }
  textarea {
    width: 100%;
    min-height: 12rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    color: var(--fg);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.85rem;
  }
  input[type=text] {
    width: 100%;
    padding: 0.55rem 0.75rem;
    margin-bottom: 0.75rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
    color: var(--fg);
  }
  button {
    margin-top: 0.75rem;
    padding: 0.55rem 1.1rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    color: var(--fg);
    font-size: 0.95rem;
    cursor: pointer;
  }
  ul { color: var(--muted); }
`;

export function homePage(origin: string): string {
  return documentShell(
    'doc-slop',
    MESSAGE_STYLES,
    `<div class="ds-page">
<h1>doc-slop</h1>
<p>Paste in an HTML plan, get back a link you can share. No accounts, no sign-in.
Uploads are sanitized server-side and served with a strict Content-Security-Policy,
so the published page is HTML and CSS only &mdash; never JavaScript.</p>

<h2>Upload with curl</h2>
<pre><code>curl -sS -X POST "${escapeHtml(origin)}/api/plans" \\
  -H 'Content-Type: text/html' \\
  --data-binary @plan.html</code></pre>
<p>The response is JSON: <code>{ "id", "url", "downloadUrl" }</code>. JSON input works too:
<code>{ "html": "&lt;h1&gt;Hi&lt;/h1&gt;", "title": "My plan" }</code> with
<code>Content-Type: application/json</code>. Maximum body size is 1 MB.</p>

<h2>Or paste it here</h2>
<form method="POST" action="/api/plans-form">
  <input type="text" name="title" placeholder="Title (optional)">
  <textarea name="html" placeholder="&lt;h1&gt;My plan&lt;/h1&gt;" required></textarea>
  <button type="submit">Create link</button>
</form>

<h2>What gets removed</h2>
<ul>
  <li>Scripts, iframes, embeds, media and images</li>
  <li>Forms and form controls</li>
  <li><code>on*</code> event handler attributes</li>
  <li><code>javascript:</code> and <code>data:</code> URLs</li>
</ul>
<p><code>&lt;style&gt;</code> blocks, inline <code>style</code> attributes, tables and all
semantic markup are kept as-is.</p>
</div>`,
  );
}

export function createdPage(id: string, url: string, downloadUrl: string): string {
  return documentShell(
    'Plan created',
    MESSAGE_STYLES,
    `<div class="ds-page">
<h1>Plan created</h1>
<p>Your plan is live at the link below.</p>
<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
<p><a href="${escapeHtml(downloadUrl)}">Download HTML</a> &middot; id <code>${escapeHtml(id)}</code></p>
<p><a href="/">Share another one</a></p>
</div>`,
  );
}

export function errorPage(status: number, message: string): string {
  return documentShell(
    `${status}`,
    MESSAGE_STYLES,
    `<div class="ds-page">
<h1>${status}</h1>
<p>${escapeHtml(message)}</p>
<p><a href="/">Go to doc-slop</a></p>
</div>`,
  );
}
