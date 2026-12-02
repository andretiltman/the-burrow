/**
 * The HA sidebar (ingress) serves the Burrow under `/api/hassio_ingress/<token>`,
 * but the app asks for `/api/...`, `/demo/...` and `/map/...` from the root.
 * Only for a page HA's ingress proxy sent (ha-ingress.ts), index.html gets its
 * own addresses prefixed and this script first in its head: it sets
 * `window.__BURROW_BASE__` (client/src/base.ts) and adds the prefix to every
 * root address the page then asks for, through fetch, XHR, history and the
 * src/href of elements, plus the one stylesheet picture (--parchment).
 * A page outside the sidebar is served exactly as before.
 */

const SHIM = `(function () {
  var P = __PREFIX__;
  window.__BURROW_BASE__ = P;
  function fix(u) {
    return typeof u === 'string' && u.charAt(0) === '/' && u.charAt(1) !== '/' && u !== P && u.indexOf(P + '/') !== 0 ? P + u : u;
  }
  function fixUrl(u) {
    if (u instanceof URL) {
      if (u.origin !== location.origin || u.pathname.indexOf(P + '/') === 0) return u;
      var c = new URL(u.href); c.pathname = P + u.pathname; return c;
    }
    return fix(u);
  }
  var F = window.fetch;
  window.fetch = function (input, init) {
    if (input instanceof Request) {
      var u = new URL(input.url);
      if (u.origin === location.origin && u.pathname.indexOf(P + '/') !== 0) { u.pathname = P + u.pathname; input = new Request(u.href, input); }
      return F.call(this, input, init);
    }
    return F.call(this, fixUrl(input), init);
  };
  var X = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) { arguments[1] = fixUrl(url); return X.apply(this, arguments); };
  if (navigator.sendBeacon) { var B = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (url, data) { return B(fixUrl(url), data); }; }
  var PS = history.pushState, RS = history.replaceState;
  history.pushState = function (s, t, u) { return PS.call(this, s, t, u == null ? u : fixUrl(u)); };
  history.replaceState = function (s, t, u) { return RS.call(this, s, t, u == null ? u : fixUrl(u)); };
  var SA = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    var k = String(name).toLowerCase();
    return SA.call(this, name, k === 'src' || k === 'href' || k === 'poster' || k === 'action' ? fix(value) : value);
  };
  [[HTMLImageElement, 'src'], [HTMLScriptElement, 'src'], [HTMLLinkElement, 'href'], [HTMLAnchorElement, 'href'],
   [HTMLMediaElement, 'src'], [HTMLSourceElement, 'src'], [HTMLVideoElement, 'poster'], [HTMLIFrameElement, 'src'],
   [HTMLFormElement, 'action']].forEach(function (pair) {
    var d = Object.getOwnPropertyDescriptor(pair[0].prototype, pair[1]);
    if (!d || !d.set) return;
    Object.defineProperty(pair[0].prototype, pair[1], {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { d.set.call(this, fix(v)); },
    });
  });
  document.documentElement.style.setProperty('--parchment', 'url(' + P + '/map/parchment.webp)');
})();`;

/** index.html for a page inside the HA sidebar: its root addresses prefixed, the shim first. */
export function ingressDocument(html: string, prefix: string): string {
  if (!prefix) return html;
  const prefixed = html.replace(/\b(src|href)="\/(?!\/)/g, `$1="${prefix}/`);
  const shim = `<script>${SHIM.replace('__PREFIX__', JSON.stringify(prefix))}</script>`;
  return /<head[^>]*>/i.test(prefixed) ? prefixed.replace(/<head[^>]*>/i, (tag) => `${tag}${shim}`) : `${shim}${prefixed}`;
}
