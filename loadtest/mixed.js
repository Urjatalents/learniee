import http from 'k6/http';
import crypto from 'k6/crypto';
import { check, sleep } from 'k6';

const BASE = 'https://test.learniee.com';
const N = 20;
const FILE = 'x'.repeat(50 * 1024);
const sessions = JSON.parse(open('./sessions.json'));
const pages = ['/api/parent/dashboard','/api/parent/my-classes','/api/parent/calendar','/api/parent/wallet','/api/parent/next-action'];
const JSONH = { 'Content-Type': 'application/json' };

export const options = {
  scenarios: {
    browse: { executor: 'ramping-vus', exec: 'browse', stages: [
      { duration: '1m', target: 1000 }, { duration: '2m', target: 2000 },
      { duration: '2m', target: 3000 }, { duration: '2m', target: 3000 }, { duration: '1m', target: 0 } ] },
    rush: { executor: 'per-vu-iterations', exec: 'rush', vus: N, iterations: 1, startTime: '5m', maxDuration: '3m' },
    upload: { executor: 'constant-arrival-rate', exec: 'upload', rate: 5, timeUnit: '1s', duration: '7m', preAllocatedVUs: 30, maxVUs: 100, startTime: '30s' },
    logins: { executor: 'constant-arrival-rate', exec: 'logins', rate: 2, timeUnit: '1s', duration: '7m', preAllocatedVUs: 10, maxVUs: 50, startTime: '30s' },
    webhook: { executor: 'constant-arrival-rate', exec: 'webhook', rate: 3, timeUnit: '1s', duration: '7m', preAllocatedVUs: 10, maxVUs: 50, startTime: '30s' },
  },
  thresholds: {
    'http_req_failed{scenario:browse}': ['rate<0.01'],
    'http_req_duration{scenario:browse}': ['p(95)<1500'],
    'checks{scenario:rush}': ['rate==1'],
    'checks{scenario:upload}': ['rate>0.99'],
    'checks{scenario:logins}': ['rate>0.99'],
    'checks{scenario:webhook}': ['rate==1'],
  },
};

function doLogin(email) {
  const r = http.post(BASE + '/api/auth/login', JSON.stringify({ email, password: __ENV.PASS }), { headers: JSONH });
  const t = r.cookies.idToken && r.cookies.idToken[0].value;
  return { r, t };
}

export function setup() {
  const parents = [], teachers = [];
  for (let i = 1; i <= N; i++) { const x = doLogin(`loadtest-parent${i}@example.com`); if (!x.t) throw new Error('parent login ' + i); parents.push(x.t); sleep(0.3); }
  for (let i = 1; i <= N; i++) { const x = doLogin(`loadtest-teacher${i}@example.com`); if (!x.t) throw new Error('teacher login ' + i); teachers.push(x.t); sleep(0.3); }
  return { parents, teachers };
}

export function browse(d) {
  const p = { headers: { Cookie: 'idToken=' + d.parents[(__VU - 1) % N] } };
  const r = http.get(BASE + pages[Math.floor(Math.random() * pages.length)], p);
  check(r, { 'status 200': (x) => x.status === 200 });
  sleep(20 + Math.random() * 10);
}

export function logins() {
  const x = doLogin(`loadtest-parent${1 + Math.floor(Math.random() * N)}@example.com`);
  check(x.r, { 'login 200': (r) => r.status === 200 });
}

export function upload(d) {
  const t = d.teachers[Math.floor(Math.random() * N)];
  const r = http.post(BASE + '/api/upload/presign',
    JSON.stringify({ folder: 'course-media', fileName: `mx-${__VU}-${__ITER}.pdf`, contentType: 'application/pdf' }),
    { headers: { ...JSONH, Cookie: 'idToken=' + t } });
  const ok = check(r, { 'presign 200': (x) => x.status === 200 });
  if (ok && __ITER % 5 === 0) {
    const p = http.put(r.json('uploadUrl'), FILE, { headers: { 'Content-Type': 'application/pdf' } });
    check(p, { 'S3 200': (x) => x.status === 200 });
  }
}

export function webhook() {
  const b = JSON.stringify({ event: 'payment.authorized', n: Math.random() });
  const sig = crypto.hmac('sha256', __ENV.WH, b, 'hex');
  const r = http.post(BASE + '/api/webhooks/razorpay', b, { headers: { ...JSONH, 'x-razorpay-signature': sig } });
  check(r, { 'webhook 200': (x) => x.status === 200 });
}

export function rush(d) {
  const i = __VU;
  const sid = sessions.find((s) => s.i === i).session;
  const hdr = (t) => ({ headers: { Cookie: 'idToken=' + t, 'Content-Type': 'application/json' } });
  const T = hdr(d.teachers[i - 1]);
  const P = hdr(d.parents[i - 1]);
  const u = (role, act) => `${BASE}/api/${role}/class-sessions/${sid}/${act}`;
  const r1 = [];
  for (let k = 0; k < 5; k++) { r1.push(['POST', u('teacher', 'start'), null, T]); r1.push(['POST', u('parent', 'join'), null, P]); }
  for (const r of http.batch(r1)) check(r, { 'start/join 200': (x) => x.status === 200 });
  sleep(2);
  const r2 = [];
  for (let k = 0; k < 5; k++) r2.push(['POST', u('teacher', 'end'), null, T]);
  for (const r of http.batch(r2)) check(r, { 'end 200': (x) => x.status === 200 });
}
