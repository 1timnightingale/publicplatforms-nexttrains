import htmlPage from './index.html';
import updatesPage from './updates.html';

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

    // API Route to fetch the updates metrics JSON directly from KV
    if (url.pathname === '/api/updates-data') {
      try {
        const data = await env.PLATFORMS_KV.get('darwin_updates_data');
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

    // Serve the Updates HTML Application
    if (url.pathname === '/updates') {
      return new Response(updatesPage, {
        headers: {
          'Content-Type': 'text/html;charset=UTF-8'
        }
      });
    }

    // Serve the HTML Map Application
    return new Response(htmlPage, {
      headers: {
        'Content-Type': 'text/html;charset=UTF-8'
      }
    });
  }
};
