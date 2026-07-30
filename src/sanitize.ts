/**
 * HTML sanitizer built on the Workers-native HTMLRewriter.
 *
 * We deliberately do not hand-roll a parser: HTMLRewriter is a real streaming
 * HTML5 parser (lol-html), so it sees the same tree a browser would, which is
 * exactly what a sanitizer needs in order to not be fooled by weird markup.
 *
 * This is the first line of defense. The second one is the strict CSP that the
 * viewer pages are served with (see src/index.ts), which blocks any network
 * access even from CSS `url()` / `@import` — that is why we do not need to
 * parse CSS at all and can keep `<style>` blocks and `style` attributes.
 */

/** Elements dropped together with everything inside them. */
const DROP_WITH_CONTENT = [
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'img',
  'picture',
  'source',
  'video',
  'audio',
  'track',
  'canvas',
  'svg',
  'math',
  'link',
  // All <meta> is dropped: the viewer page supplies its own charset/viewport.
  'meta',
  'base',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'template',
  'slot',
  'portal',
  // Raw-text containers: HTMLRewriter hands us their contents as unparsed text,
  // so markup inside them would survive untouched. Nothing of value is lost.
  'noscript',
  'noembed',
  'noframes',
];

/**
 * Document-level wrappers. The stored plan is embedded into our own page, so we
 * unwrap these and keep their children instead of nesting documents.
 */
const UNWRAP = ['html', 'head', 'body'];

/** Attributes that carry a URL and therefore need a scheme check. */
const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'srcset',
  'action',
  'formaction',
  'poster',
  'background',
  'data',
  'codebase',
  'cite',
  'longdesc',
  'ping',
  'manifest',
  'profile',
  'usemap',
  'xlink:href',
]);

/** Schemes allowed in URL attributes. Relative URLs and fragments are fine too. */
const ALLOWED_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

/** Named character references that can appear inside a URL scheme. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  colon: ':',
  tab: '\t',
  newline: '\n',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  sol: '/',
  nbsp: ' ',
};

/**
 * Decodes HTML character references, in a single pass like a browser does.
 *
 * HTMLRewriter reports attribute values exactly as written in the source, so
 * `href="java&#115;cript:..."` reaches us undecoded while the browser resolves
 * it to a working `javascript:` URL. The scheme check must run on the decoded
 * value, or it is trivially bypassed.
 */
function decodeEntities(value: string): string {
  return value.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);?/g, (match, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/**
 * A URL value is unsafe when it has an explicit scheme that is not allowlisted
 * (`javascript:`, `data:`, `vbscript:`, ...). Whitespace and control characters
 * are stripped first because browsers ignore them when resolving the scheme.
 */
function isUnsafeUrl(rawValue: string): boolean {
  const value = decodeEntities(rawValue).replace(/[\u0000-\u0020]/g, '').toLowerCase();
  const match = /^([a-z][a-z0-9+.\-]*):/.exec(value);
  if (!match) return false; // relative URL or fragment
  return !ALLOWED_SCHEMES.has(match[1]);
}

/** Strips event handlers (`on*`) and URL attributes with a disallowed scheme. */
class AttributeScrubber {
  element(element: Element): void {
    for (const [name, value] of [...element.attributes]) {
      const lower = name.toLowerCase();
      if (lower.startsWith('on')) {
        element.removeAttribute(name);
        continue;
      }
      if (URL_ATTRIBUTES.has(lower) && isUnsafeUrl(value)) {
        element.removeAttribute(name);
      }
    }
  }
}

export interface SanitizeResult {
  html: string;
  /** Text of the original <title>, if the upload had one. */
  title: string | null;
}

/**
 * Sanitizes an HTML document/fragment and extracts its <title>.
 * Returns a fragment safe to embed in the viewer page.
 */
export async function sanitizeHtml(input: string): Promise<SanitizeResult> {
  const titleParts: string[] = [];

  let rewriter = new HTMLRewriter()
    .on('*', new AttributeScrubber())
    .on('title', {
      element(element) {
        // Drop the tags; the text handler below drops the text itself, so the
        // title never reaches the output while still being readable here.
        element.removeAndKeepContent();
      },
      text(chunk) {
        titleParts.push(chunk.text);
        chunk.remove();
      },
    });

  for (const tag of DROP_WITH_CONTENT) {
    rewriter = rewriter.on(tag, {
      element(element) {
        element.remove();
      },
    });
  }

  for (const tag of UNWRAP) {
    rewriter = rewriter.on(tag, {
      element(element) {
        element.removeAndKeepContent();
      },
    });
  }

  const html = await rewriter.transform(new Response(input)).text();
  const title = titleParts.join('').trim();

  return { html, title: title.length > 0 ? title : null };
}
