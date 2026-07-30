import { sanitizeHtml } from './sanitize';
import { createdPage, downloadPage, errorPage, homePage, viewerPage } from './templates';

export interface Env {
  PLANS: KVNamespace;
}

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

/** URL-safe alphabet with exactly 64 symbols, so 6 random bits map without bias. */
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ID_LENGTH = 10;

function randomId(): string {
  const bytes = new Uint8Array(ID_LENGTH);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const byte of bytes) id += ID_ALPHABET[byte & 63];
  return id;
}

/**
 * Returns an id that is not in use yet. Collisions are astronomically unlikely
 * (64^10 keyspace) but we still check, because silently overwriting somebody
 * else's plan would be much worse than a second round trip.
 */
async function allocateId(env: Env): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomId();
    if ((await env.PLANS.get(id)) === null) return id;
  }
  throw new Error('Could not allocate a free plan id');
}

/** Headers for any page that renders user-supplied HTML. */
function viewerHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    // Second line of defense after sanitization: nothing may load or execute,
    // inline CSS is the only thing allowed.
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function htmlResponse(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: viewerHeaders(extra) });
}

/** Reads the body, rejecting anything over the size limit. */
async function readBody(request: Request): Promise<string | null> {
  const declared = request.headers.get('Content-Length');
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) return null;

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) return null;
  return new TextDecoder().decode(buffer);
}

interface StoredPlan {
  html: string;
  title: string | null;
}

async function storePlan(env: Env, rawHtml: string, explicitTitle?: string): Promise<{ id: string; title: string | null }> {
  const { html, title: extractedTitle } = await sanitizeHtml(rawHtml);
  const title = (explicitTitle ?? extractedTitle ?? '').trim() || null;
  const id = await allocateId(env);
  await env.PLANS.put(id, html, { metadata: { title } });
  return { id, title };
}

async function loadPlan(env: Env, id: string): Promise<StoredPlan | null> {
  const { value, metadata } = await env.PLANS.getWithMetadata<{ title?: string | null }>(id, 'text');
  if (value === null) return null;
  return { html: value, title: metadata?.title ?? null };
}

function planUrls(origin: string, id: string) {
  return {
    url: `${origin}/p/${id}`,
    downloadUrl: `${origin}/p/${id}/download`,
  };
}

async function handleCreate(request: Request, env: Env, origin: string): Promise<Response> {
  const body = await readBody(request);
  if (body === null) {
    return json({ error: 'Payload too large. The maximum plan size is 1 MB.' }, 413);
  }

  const contentType = request.headers.get('Content-Type') ?? '';
  let rawHtml = body;
  let explicitTitle: string | undefined;

  if (contentType.includes('application/json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return json({ error: 'Invalid JSON body.' }, 400);
    }
    const payload = parsed as { html?: unknown; title?: unknown };
    if (typeof payload?.html !== 'string') {
      return json({ error: 'JSON body must contain an "html" string field.' }, 400);
    }
    rawHtml = payload.html;
    if (typeof payload.title === 'string') explicitTitle = payload.title;
  }

  if (rawHtml.trim().length === 0) {
    return json({ error: 'Empty body. Send the HTML to publish.' }, 400);
  }

  const { id } = await storePlan(env, rawHtml, explicitTitle);
  return json({ id, ...planUrls(origin, id) }, 201);
}

async function handleCreateFromForm(request: Request, env: Env, origin: string): Promise<Response> {
  const body = await readBody(request);
  if (body === null) {
    return htmlResponse(errorPage(413, 'That plan is larger than the 1 MB limit.'), 413);
  }

  const form = new URLSearchParams(body);
  const rawHtml = form.get('html') ?? '';
  const title = form.get('title') ?? undefined;
  if (rawHtml.trim().length === 0) {
    return htmlResponse(errorPage(400, 'The "html" field is required.'), 400);
  }

  const { id } = await storePlan(env, rawHtml, title);
  const urls = planUrls(origin, id);
  return htmlResponse(createdPage(id, urls.url, urls.downloadUrl), 201);
}

function notFound(): Response {
  return htmlResponse(errorPage(404, 'No plan with that link. It may never have existed.'), 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;
    const path = url.pathname;

    if (path === '/' && request.method === 'GET') {
      return htmlResponse(homePage(origin));
    }

    if (path === '/api/plans') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      return handleCreate(request, env, origin);
    }

    if (path === '/api/plans-form') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      return handleCreateFromForm(request, env, origin);
    }

    const planMatch = /^\/p\/([A-Za-z0-9_-]{1,64})(\/download)?$/.exec(path);
    if (planMatch) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json({ error: 'Method not allowed.' }, 405);
      }
      const id = planMatch[1];
      const isDownload = planMatch[2] !== undefined;
      const plan = await loadPlan(env, id);
      if (plan === null) return notFound();

      const title = plan.title ?? `Plan ${id}`;
      if (isDownload) {
        return htmlResponse(downloadPage(title, plan.html), 200, {
          'Content-Disposition': `attachment; filename="plan-${id}.html"`,
        });
      }
      return htmlResponse(viewerPage(id, title, plan.html));
    }

    return notFound();
  },
} satisfies ExportedHandler<Env>;
