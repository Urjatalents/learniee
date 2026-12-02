import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 10 },
    { duration: '2m', target: 50 },
    { duration: '2m', target: 100 },
    { duration: '2m', target: 200 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500'],
  },
};

export default function () {
  for (const path of ['/', '/courses', '/blog']) {
    const r = http.get('https://test.learniee.com' + path);
    check(r, { 'status 200': (x) => x.status === 200 });
    sleep(1 + Math.random() * 2);
  }
}