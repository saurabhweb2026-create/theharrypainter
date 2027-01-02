const TO = 'saurabh.web2026@gmail.com';
const FROM = { email: 'leads@proidlabs.com', name: 'The Harry Painter' };
export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('Not found', { status: 404 });
    const q = await request.json().catch(() => ({}));
    const subject = String(q.subject || 'New lead').slice(0, 180);
    const text = String(q.text || '').slice(0, 20000);
    try {
      await env.EMAIL.send({ from: FROM, to: TO, subject, text });
      return Response.json({ ok: true });
    } catch (e) {
      return Response.json({ ok: false, error: String(e && (e.code || e.message) || e) }, { status: 500 });
    }
  },
};
