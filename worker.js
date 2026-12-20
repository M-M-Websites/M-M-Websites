// Paths that have no page of their own but that people (or crawlers trimming a URL) try.
// /work/ is what the case study breadcrumbs point at; the others are short links that are easy
// to say on a call or put in an email (mnmwebsitesforyou.com/pricing). Each goes to its section.
const SECTIONS = { work: "work", pricing: "pricing", seo: "seo", services: "services", process: "process", faq: "faq", contact: "start", start: "start" };
const REDIRECTS = {};
for (const [path, id] of Object.entries(SECTIONS)) REDIRECTS["/" + path] = REDIRECTS["/" + path + "/"] = "/#" + id;
// Manage billing (Stripe Customer Portal) for clients. 302: the portal address is Stripe's, not ours.
const BILLING = "https://billing.stripe.com/p/login/7sY28qcdi8Bg29nbfEaEE00";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // www.<domain> -> https://<domain>, keeping the path and query. Works for any domain,
    // so scripts/set-domain.sh needs no change here.
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4);
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }
    const to = REDIRECTS[url.pathname];
    if (to) return Response.redirect(new URL(to, url).toString(), 301);
    if (url.pathname === "/billing" || url.pathname === "/billing/") return Response.redirect(BILLING, 302);
    const res = await env.ASSETS.fetch(request);
    // Static assets add a missing trailing slash (/privacy -> /privacy/) with a temporary 307.
    // Make it permanent, so search engines keep only the slash URL.
    if (res.status === 307) {
      const loc = res.headers.get("location");
      const next = loc && new URL(loc, url);
      if (next && next.origin === url.origin && next.pathname === url.pathname + "/") return Response.redirect(next.toString(), 301);
    }
    return res;
  },
};
