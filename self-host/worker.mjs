import app from '../dist/server/index.js';

const encoder = new TextEncoder();
const digest = text => crypto.subtle.digest('SHA-256', encoder.encode(text));

// One private chart installation per owner. Authenticate before routing any request to the chart.
export default {
  async fetch(request, env) {
    if (!env.CHART_PASSWORD || !env.PEPPERSTONE_STORAGE_KEY || !env.DB) {
      return new Response('Configure DB and Worker secrets before opening the chart.', { status: 503 });
    }
    const header = request.headers.get('Authorization') || '';
    const expected = 'Basic ' + btoa('chart:' + env.CHART_PASSWORD);
    const [left, right] = await Promise.all([digest(header), digest(expected)]);
    // Workers provides timingSafeEqual for fixed-length buffers.
    if (!crypto.subtle.timingSafeEqual(left, right)) {
      return new Response('Sign in to Trade Planner', { status: 401, headers: {
        'WWW-Authenticate': 'Basic realm="Trade Planner", charset="UTF-8"', 'Cache-Control': 'no-store'
      } });
    }
    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    headers.set('oai-authenticated-user-id', 'self-host-owner');
    return app.fetch(new Request(request, { headers }), env);
  }
};
