// Pasted HTML, for editors that keep only what formatted text needs.

/** Pasted HTML with bold, italic, underline, and strikethrough written as
 * tags. The page's security policy keeps the browser from reading style
 * attributes, so styles such as Google Keep's and Google Docs' spans are
 * read here first. */
export function semanticHtml(html: string): string {
  // Under another name, the policy has nothing to refuse.
  const named = html.replace(/<[a-z][^>]*>/gi, (tag) => tag.replace(/(\s)style(\s*=)/gi, "$1data-style$2"));
  const page = new DOMParser().parseFromString(named, "text/html");
  for (const element of Array.from(page.body.querySelectorAll("[data-style]"))) {
    const style = (element.getAttribute("data-style") ?? "").toLowerCase();
    const weight = /font-weight\s*:\s*([a-z0-9]+)/.exec(style)?.[1];
    const tags: string[] = [];
    if (weight && (weight === "bold" || weight === "bolder" || Number(weight) >= 600)) tags.push("strong");
    if (/font-style\s*:\s*italic/.test(style)) tags.push("em");
    if (/text-decoration[^;]*underline/.test(style)) tags.push("u");
    if (/text-decoration[^;]*line-through/.test(style)) tags.push("s");
    let inner: Element = element;
    // Google Docs wraps everything it copies in <b style="font-weight:normal">.
    if (element.tagName === "B" && weight !== undefined && tags[0] !== "strong") {
      inner = page.createElement("span");
      inner.append(...Array.from(element.childNodes));
      element.replaceWith(inner);
    }
    for (const tag of tags) {
      const wrapper = page.createElement(tag);
      wrapper.append(...Array.from(inner.childNodes));
      inner.append(wrapper);
      inner = wrapper;
    }
  }
  return page.body.innerHTML;
}
