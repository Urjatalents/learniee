const BASE = 'https://test.learniee.com';
const N = Number(process.argv[2] || 500);
const HOLD = Number(process.argv[3] || 150) * 1000;
const RAMP = 60_000;
const PASS = process.env.PASS;

async function login(i) {
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `loadtest-parent${i}@example.com`, password: PASS }),
  });
  const c = r.headers.getSetCookie().find((x) => x.startsWith('idToken='));
  if (!c) throw new Error('login ' + i + ' failed ' + r.status);
  return c.split(';')[0];
}

const tokens = [];
for (let i = 1; i <= 20; i++) tokens.push(await login(i));

const ac = new AbortController();
const st = { ok: 0, fail: 0, open: 0, ended: 0, events: 0, bytes: 0, codes: {}, ttfb: [] };

async function stream(i) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE + '/api/realtime', { headers: { Cookie: tokens[i % 20] }, signal: ac.signal });
    st.codes[res.status] = (st.codes[res.status] || 0) + 1;
    if (res.status !== 200) { st.fail++; return; }
    st.ok++; st.open++; st.ttfb.push(Date.now() - t0);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      st.bytes += value.length;
      st.events += (dec.decode(value).match(/^data:/gm) || []).length;
    }
    st.open--; st.ended++;
  } catch (e) {
    if (e.name !== 'AbortError') { st.fail++; st.err = e.cause?.code || e.message; }
    else st.open--;
  }
}

const gap = RAMP / N;
for (let i = 0; i < N; i++) { stream(i); await new Promise((r) => setTimeout(r, gap)); }
console.log('ALL OPENED. START THE WRITER NOW.');

const t = setInterval(() => console.log(`open=${st.open} ok=${st.ok} fail=${st.fail} ended=${st.ended} events=${st.events} codes=${JSON.stringify(st.codes)}`), 10_000);
await new Promise((r) => setTimeout(r, HOLD));
clearInterval(t); ac.abort();
await new Promise((r) => setTimeout(r, 1000));
st.ttfb.sort((a, b) => a - b);
console.log('FINAL', JSON.stringify({ ...st, ttfb: undefined, ttfb_p50: st.ttfb[Math.floor(st.ttfb.length * 0.5)], ttfb_p95: st.ttfb[Math.floor(st.ttfb.length * 0.95)], ttfb_max: st.ttfb.at(-1) }));
process.exit(0);