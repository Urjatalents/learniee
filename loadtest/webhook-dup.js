import http from 'k6/http';
import crypto from 'k6/crypto';
import { check } from 'k6';

export const options = {
  scenarios: { dup: { executor: 'shared-iterations', vus: 20, iterations: 20, maxDuration: '1m' } },
};

export default function () {
  const body = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: __ENV.PAY, order_id: __ENV.ORDER } } },
  });
  const sig = crypto.hmac('sha256', __ENV.WH, body, 'hex');
  const r = http.post('https://test.learniee.com/api/webhooks/razorpay', body,
    { headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig } });
  check(r, { 'not 5xx': (x) => x.status < 500, '200': (x) => x.status === 200 });
}