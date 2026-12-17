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
    return env.ASSETS.fetch(request);
  },
};
