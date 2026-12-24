import { VERSIONS } from "./asset-versions.js"; // written by scripts/stamp-assets.cjs

// Paths that have no page of their own but that people (or crawlers trimming a URL) try.
// /work/ is what the case study breadcrumbs point at; the others are short links that are easy
// to say on a call or put in an email (mnmwebsitesforyou.com/pricing). Each goes to its section.
const SECTIONS = { work: "work", pricing: "pricing", services: "services", process: "process", faq: "faq", contact: "start", start: "start" };
const REDIRECTS = {};
for (const [path, id] of Object.entries(SECTIONS)) REDIRECTS["/" + path] = REDIRECTS["/" + path + "/"] = "/#" + id;
// Names people guess for the pages we have.
const ALIASES = {
  home: "/", about: "/#why", portfolio: "/#work", prices: "/#pricing", faqs: "/#faq", "contact-us": "/#start", quote: "/#start", "seo-services": "/seo/",
  "privacy-policy": "/privacy/", "privacy-notice": "/privacy/",
  "terms-of-service": "/terms/", "terms-and-conditions": "/terms/", "terms-of-use": "/terms/", "tos": "/terms/",
  refund: "/refunds/", "refund-policy": "/refunds/", "refunds-policy": "/refunds/", cancellation: "/refunds/", "cancellation-policy": "/refunds/",
};
for (const [path, to] of Object.entries(ALIASES)) REDIRECTS["/" + path] = REDIRECTS["/" + path + "/"] = to;
// Manage billing (Stripe Customer Portal) for clients. 302: the portal address is Stripe's, not ours.
const BILLING = "https://billing.stripe.com/p/login/7sY28qcdi8Bg29nbfEaEE00";

// Shown only if Cloudflare's static assets can't be reached at all.
const DOWN = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Back shortly | M&amp;M Websites</title><body style="font:17px/1.5 system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 1.25rem;color:#16171b;background:#f3efe7"><h1 style="font-size:1.6rem">We’ll be back in a moment</h1><p>This page couldn’t load just now. Please try again in a minute or two.</p><p>Need us now? Email <a href="mailto:mnmwebsitesforyou@gmail.com">mnmwebsitesforyou@gmail.com</a>.</p></body></html>`;

// Redirects made here don't pass through _headers, so they carry the same transport headers.
function redirect(location, status) {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // www.<domain> -> https://<domain>, keeping the path and query. Works for any domain,
    // so scripts/set-domain.sh needs no change here.
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4);
      url.protocol = "https:";
      url.port = "";
      return redirect(url.toString(), 301);
    }
    const key = url.pathname.toLowerCase();
    const to = REDIRECTS[key];
    if (to) return redirect(new URL(to, url).toString(), 301);
    if (key === "/billing" || key === "/billing/") return redirect(BILLING, 302);
    let res;
    try {
      res = await env.ASSETS.fetch(request);
    } catch (err) {
      console.error("assets fetch failed", url.pathname, String(err)); // shows in Workers Logs
      return new Response(DOWN, {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Retry-After": "120",
          "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    // /Terms/ or /WORK/AVO-Advertising: addresses are lowercase, so try that before giving up.
    if (res.status === 404 && url.pathname !== key) {
      const lower = new URL(url);
      lower.pathname = key;
      const found = await env.ASSETS.fetch(new Request(lower, { method: "HEAD" }));
      if (found.status < 400) return redirect(lower.toString(), 301);
    }
    // Static assets add a missing trailing slash (/privacy -> /privacy/) and drop index.html with a temporary 307.
    // Make both permanent, so search engines keep only the one URL.
    if (res.status === 307) {
      const loc = res.headers.get("location");
      const next = loc && new URL(loc, url);
      if (next && next.origin === url.origin && (next.pathname === url.pathname + "/" || next.pathname === url.pathname.replace(/index\.html$/, ""))) return redirect(next.toString(), 301);
    }
    // site.css?v=<hash> and main.js?v=<hash> are cached for a year (_headers). While a deploy spreads, a new page
    // can ask a location that still has the old file: don't let a browser keep that mismatch.
    const version = VERSIONS[url.pathname];
    if (version && url.searchParams.get("v") !== version) {
      res = new Response(res.body, res);
      res.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    }
    // The *.workers.dev address is a backup for troubleshooting (see README); keep it out of search results.
    if (url.hostname.endsWith(".workers.dev")) {
      res = new Response(res.body, res);
      res.headers.set("X-Robots-Tag", "noindex");
    }
    return res;
  },
};
