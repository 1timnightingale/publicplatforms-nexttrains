import htmlPage from './index.html';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // API Route to fetch the metrics JSON directly from KV
    if (url.pathname === '/api/data') {
      try {
        const data = await env.PLATFORMS_KV.get('platforms_data');
        return new Response(data || '{}', {
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500 });
      }
    }

    // Serve the HTML Map Application
    return new Response(htmlPage, {
      headers: {
        'Content-Type': 'text/html;charset=UTF-8'
      }
    });
  }
};
