import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'https://test.learniee.com';

export default function () {
  for (const path of ['/', '/courses', '/blog']) {
    const r = http.get(BASE + path);
    check(r, { 'status 200': (x) => x.status === 200 });
    sleep(1);
  }
}
