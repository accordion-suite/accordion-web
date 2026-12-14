// Links as people type them, in Docs and Mail: which words are addresses, and
// which addresses are safe to open.

/** A link's address if it's a web page or an email address, as the server
 * allows. Anything else, such as `javascript:`, isn't a link. */
export function safeLink(href: string): string | null {
  const trimmed = href.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(trimmed) || trimmed.length > 2048 || /\p{Cc}/u.test(trimmed)) return null;
  return trimmed;
}

/** What someone typed as a link's address, as one: a web address without
 * its `https://` gets it. */
export function linkFromTyped(typed: string): string | null {
  const trimmed = typed.trim();
  if (!trimmed) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return safeLink(trimmed);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return safeLink(`mailto:${trimmed}`);
  return safeLink(`https://${trimmed}`);
}

/** Common endings of web addresses written without `https://` or `www.`,
 * so "example.org" becomes a link but "plans.html" and "e.g." don't. */
const DOMAINS =
  "com|org|net|edu|gov|mil|int|info|biz|io|dev|app|ai|co|me|tv|us|uk|ca|au|nz|ie|de|fr|es|it|nl|be|ch|at|se|no|dk|fi|pl|pt|br|mx|in|jp|cn|kr|ru|eu|xyz|online|site|blog|shop|news";
const BARE = new RegExp(`^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${DOMAINS})(?::\\d+)?(?:[/?#]\\S*)?$`, "i");

/** Where a link is in `word`, a run of text between spaces, and where it
 * goes, or null if it isn't an address. Punctuation around it, such as a
 * sentence's full stop or brackets, stays out of the link. */
export function linkInWord(word: string): { start: number; end: number; href: string } | null {
  let start = 0;
  let end = word.length;
  while (start < end && /[("'‘“<[]/.test(word[start]!)) start++;
  for (;;) {
    const last = word[end - 1];
    if (last === undefined || end <= start) break;
    if (/[.,;:!?"'’”>\]]/.test(last)) end--;
    else if (last === ")" && !word.slice(start, end - 1).includes("(")) end--;
    else break;
  }
  const text = word.slice(start, end);
  const address =
    /^(https?:\/\/|mailto:)\S+$/i.test(text) ||
    /^www\.[^\s.]+\.\S+$/i.test(text) ||
    /^[^\s@/:]+@([a-z0-9-]+\.)+[a-z]{2,}$/i.test(text) ||
    BARE.test(text);
  const href = address ? linkFromTyped(text) : null;
  // "https://" alone isn't anywhere yet.
  if (!href || /^(https?:\/\/|mailto:)$/i.test(text)) return null;
  return { start, end, href };
}
