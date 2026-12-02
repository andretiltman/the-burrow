/**
 * The Home Assistant sidebar serves the Burrow under a path of its own
 * (`/api/hassio_ingress/<token>`). The server then sets `window.__BURROW_BASE__`
 * and an early script that adds it to every absolute address the page asks for
 * (server/ingress-shim.ts). The app's routes stay `/`-rooted: these two turn the
 * browser's address into a route and a route into an address. Anywhere else
 * the base is '' and both are the identity.
 */
export const BASE: string = typeof window !== 'undefined' ? ((window as { __BURROW_BASE__?: string }).__BURROW_BASE__ ?? '') : '';

/** The route the browser is on, without the sidebar's prefix. */
export function appPath(pathname: string = window.location.pathname): string {
  if (!BASE || !pathname.startsWith(BASE)) return pathname;
  return pathname.slice(BASE.length) || '/';
}

/** A route as the browser must be sent to it. */
export function appHref(path: string): string {
  return BASE && path.startsWith('/') && !path.startsWith('//') ? `${BASE}${path}` : path;
}
