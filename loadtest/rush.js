import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = 'https://test.learniee.com';
const N = 20;
const sessions = JSON.parse(open('./sessions.json'));

export const options = {
  scenarios: { rush: { executor: 'per-vu-iterations', vus: N, iterations: 1, maxDuration: '3m' } },
  thresholds: { checks: ['rate==1'] },
};

function login(email) {
  const res = http.post(BASE + '/api/auth/login',
    JSON.stringify({ email, password: __ENV.PASS }),
    { headers: { 'Content-Type': 'application/json' } });
  const t = res.cookies.idToken && res.cookies.idToken[0].value;
  if (!t) throw new Error(`Login failed for ${email}: ${res.status} ${res.body}`);
  sleep(0.3);
  return t;
}

export function setup() {
  const parents = [], teachers = [];
  for (let i = 1; i <= N; i++) parents.push(login(`loadtest-parent${i}@example.com`));
  for (let i = 1; i <= N; i++) teachers.push(login(`loadtest-teacher${i}@example.com`));
  return { parents, teachers };
}

export default function (d) {
  const i = __VU;
  const sid = sessions.find((s) => s.i === i).session;
  const hdr = (t) => ({ headers: { Cookie: 'idToken=' + t, 'Content-Type': 'application/json' } });
  const T = hdr(d.teachers[i - 1]);
  const P = hdr(d.parents[i - 1]);
  const u = (role, act) => `${BASE}/api/${role}/class-sessions/${sid}/${act}`;

  // 5 simultaneous Start taps + 5 simultaneous Join taps on the same class
  const r1 = [];
  for (let k = 0; k < 5; k++) { r1.push(['POST', u('teacher', 'start'), null, T]); r1.push(['POST', u('parent', 'join'), null, P]); }
  for (const r of http.batch(r1)) check(r, { 'start/join 200': (x) => x.status === 200 });

  sleep(2);

  // 5 simultaneous End taps
  const r2 = [];
  for (let k = 0; k < 5; k++) r2.push(['POST', u('teacher', 'end'), null, T]);
  for (const r of http.batch(r2)) check(r, { 'end 200': (x) => x.status === 200 });

  const g = http.get(`${BASE}/api/parent/class-sessions/${sid}`, P);
  check(g, { 'state 200': (x) => x.status === 200 });
}