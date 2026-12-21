export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/api/test-db") {
      try {
        const result = await env.DB
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all();

        return Response.json({
          success: true,
          tables: result.results
        });
      } catch (error) {
        return Response.json({
          success: false,
          error: error.message
        }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  },
};
