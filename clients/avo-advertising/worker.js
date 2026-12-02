export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // www.avoad.com -> https://avoad.com, keeping the path and query.
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4);
      url.protocol = "https:";
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    // The 404 page itself is served with a real 404 status.
    if (url.pathname === "/404" || url.pathname === "/404.html") {
      const page = await env.ASSETS.fetch(new Request(new URL("/404", url)));
      return new Response(page.body, { status: 404, headers: page.headers });
    }

    return env.ASSETS.fetch(request);
  },
};
