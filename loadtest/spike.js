import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = 'https://test.learniee.com';
const N = 20;

export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-vus',
      exec: 'browse',
      stages: [
        { duration: '10s', target: 200 },
        { duration: '2m', target: 200 },
        { duration: '10s', target: 0 },
      ],
    },
    recovery: {
      executor: 'constant-vus',
      exec: 'browse',
      vus: 5,
      duration: '1m',
      startTime: '2m30s',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    'http_req_duration{scenario:recovery}': ['p(95)<500'],
  },
};

export function setup() {
  const tokens = [];
  for (let i = 1; i <= N; i++) {
    const res = http.post(
      BASE + '/api/auth/login',
      JSON.stringify({ email: `loadtest-parent${i}@example.com`, password: __ENV.PASS }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    const t = res.cookies.idToken && res.cookies.idToken[0].value;
    if (!t) throw new Error(`Login ${i} failed: ${res.status} ${res.body}`);
    tokens.push(t);
    sleep(0.3);
  }
  return { tokens };
}

export function browse(data) {
  const token = data.tokens[(__VU - 1) % N];
  const params = { headers: { Cookie: 'idToken=' + token } };
  for (const path of [
    '/api/parent/dashboard',
    '/api/parent/my-classes',
    '/api/parent/calendar',
    '/api/parent/wallet',
    '/api/parent/next-action',
  ]) {
    const r = http.get(BASE + path, params);
    check(r, { 'status 200': (x) => x.status === 200, 'not 5xx': (x) => x.status < 500 });
    sleep(1 + Math.random() * 2);
  }
}