import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = 'https://test.learniee.com';
const N = 20;

export const options = {
  stages: [
    { duration: '1m', target: 1500 },
    { duration: '2m', target: 3000 },
    { duration: '2m', target: 5000 },
    { duration: '2m', target: 7000 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500'],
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

const pages = [
  '/api/parent/dashboard',
  '/api/parent/my-classes',
  '/api/parent/calendar',
  '/api/parent/wallet',
  '/api/parent/next-action',
];

export default function (data) {
  const token = data.tokens[(__VU - 1) % N];
  const params = { headers: { Cookie: 'idToken=' + token } };
  const path = pages[Math.floor(Math.random() * pages.length)];
  const r = http.get(BASE + path, params);
  check(r, { 'status 200': (x) => x.status === 200 });
  sleep(20 + Math.random() * 10);
}
