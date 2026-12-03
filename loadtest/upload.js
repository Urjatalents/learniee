import http from 'k6/http';
import { check } from 'k6';

const BASE = 'https://test.learniee.com';
const N = 20;
const FILE = 'x'.repeat(50 * 1024);

export const options = {
  scenarios: {
    up: {
      executor: 'ramping-arrival-rate',
      startRate: 10, timeUnit: '1s', preAllocatedVUs: 100, maxVUs: 300,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '1m', target: 150 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: { checks: ['rate==1'], http_req_duration: ['p(95)<2000'] },
};

export function setup() {
  const tokens = [];
  for (let i = 1; i <= N; i++) {
    const r = http.post(BASE + '/api/auth/login',
      JSON.stringify({ email: `loadtest-teacher${i}@example.com`, password: __ENV.PASS }),
      { headers: { 'Content-Type': 'application/json' } });
    const t = r.cookies.idToken && r.cookies.idToken[0].value;
    if (!t) throw new Error(`Login ${i} failed: ${r.status} ${r.body}`);
    tokens.push(t);
  }
  return { tokens };
}

export default function (d) {
  const t = d.tokens[Math.floor(Math.random() * N)];
  const r = http.post(BASE + '/api/upload/presign',
    JSON.stringify({ folder: 'course-media', fileName: `lt-${__VU}-${__ITER}.pdf`, contentType: 'application/pdf' }),
    { headers: { 'Content-Type': 'application/json', Cookie: 'idToken=' + t } });
  const ok = check(r, { 'presign 200': (x) => x.status === 200 });
  if (ok && __ITER % 5 === 0) {
    const url = r.json('uploadUrl');
    const p = http.put(url, FILE, { headers: { 'Content-Type': 'application/pdf' } });
    check(p, { 'S3 upload 200': (x) => x.status === 200 });
  }
}