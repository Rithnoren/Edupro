const BASE = "http://local.invalid";

/** Returns `next` only when a browser would keep it on this site; otherwise the home page. */
export function safeRedirectPath(next: string) {
  if (!next.startsWith("/")) return "/";
  try {
    // Parsing as a browser does catches forms such as "/\host" and "/<tab>/host".
    const url = new URL(next, BASE);
    const path = url.pathname + url.search + url.hash;
    return url.origin === BASE && !path.startsWith("//") ? path : "/";
  } catch {
    return "/";
  }
}
