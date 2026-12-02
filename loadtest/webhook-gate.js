import http from 'k6/http';
import crypto from 'k6/crypto';
import { check } from 'k6';

const URL = 'https://test.learniee.com/api/webhooks/razorpay';
const H = { 'Content-Type': 'application/json' };

export const options = {
  scenarios: {
    nosig:  { executor: 'constant-arrival-rate', rate: 30, timeUnit: '1s', duration: '1m', preAllocatedVUs: 50, exec: 'nosig' },
    badsig: { executor: 'constant-arrival-rate', rate: 30, timeUnit: '1s', duration: '1m', preAllocatedVUs: 50, exec: 'badsig' },
    goodsig:{ executor: 'constant-arrival-rate', rate: 40, timeUnit: '1s', duration: '1m', preAllocatedVUs: 60, exec: 'goodsig' },
  },
  thresholds: { http_req_duration: ['p(95)<1000'] },
};

const body = () => JSON.stringify({ event: 'payment.authorized', n: Math.random() });

export function nosig() {
  const r = http.post(URL, body(), { headers: H });
  check(r, { '400 no sig': (x) => x.status === 400 });
}
export function badsig() {
  const r = http.post(URL, body(), { headers: { ...H, 'x-razorpay-signature': 'deadbeef' } });
  check(r, { '400 bad sig': (x) => x.status === 400 });
}
export function goodsig() {
  const b = body();
  const sig = crypto.hmac('sha256', __ENV.WH, b, 'hex');
  const r = http.post(URL, b, { headers: { ...H, 'x-razorpay-signature': sig } });
  check(r, { '200 ignored': (x) => x.status === 200 });
}