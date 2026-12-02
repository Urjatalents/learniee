import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = 'https://test.learniee.com';

export const options = {
  stages: [
    { duration: '1m', target: 100 },
    { duration: '2m', target: 250 },
    { duration: '2m', target: 400 },
    { duration: '2m', target: 500 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500'],
  },
};

export function setup() {
  const res = http.post(
    BASE + '/api/auth/login',
    JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASS }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  const token = res.cookies.idToken && res.cookies.idToken[0].value;
  if (!token) throw new Error('Login failed: ' + res.status + ' ' + res.body);
  return { token };
}

export default function (data) {
  const params = { headers: { Cookie: 'idToken=' + data.token } };
  for (const path of [
    '/api/parent/dashboard',
    '/api/parent/my-classes',
    '/api/parent/calendar',
    '/api/parent/wallet',
    '/api/parent/next-action',
  ]) {
    const r = http.get(BASE + path, params);
    check(r, { 'status 200': (x) => x.status === 200 });
    sleep(1 + Math.random() * 2);
  }
}