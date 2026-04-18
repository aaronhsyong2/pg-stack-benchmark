import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = __ENV.TARGET_URL || "http://host.docker.internal:3001";

const cacheSetDuration = new Trend("cache_set_duration", true);
const cacheGetDuration = new Trend("cache_get_duration", true);
const cacheHits = new Counter("cache_hits");
const cacheMisses = new Counter("cache_misses");

export const options = {
  scenarios: {
    // Phase 2: High-concurrency write stress test
    write_stress: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "15s", target: 100 },
        { duration: "15s", target: 300 },
        { duration: "30s", target: 500 },
        { duration: "15s", target: 500 },
        { duration: "15s", target: 0 },
      ],
      exec: "cacheWrite",
    },
    read_stress: {
      executor: "ramping-vus",
      startVUs: 0,
      startTime: "5s",
      stages: [
        { duration: "15s", target: 100 },
        { duration: "15s", target: 300 },
        { duration: "30s", target: 500 },
        { duration: "15s", target: 500 },
        { duration: "15s", target: 0 },
      ],
      exec: "cacheRead",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<5000"],
    http_req_failed: ["rate<0.20"],
  },
};

export function cacheWrite() {
  const keyId = (__VU * 1000 + __ITER) % 10000;
  const key = `stress:cache:${keyId}`;
  const payload = JSON.stringify({
    key: key,
    value: {
      userId: __VU,
      sessionId: __ITER,
      data: "x".repeat(512),
      timestamp: Date.now(),
    },
    ttl_seconds: 120,
  });

  const res = http.post(`${BASE_URL}/cache/set`, payload, {
    headers: { "Content-Type": "application/json" },
  });

  cacheSetDuration.add(res.timings.duration);
  check(res, { "cache set 200": (r) => r.status === 200 });
  // No sleep — pure throughput stress
}

export function cacheRead() {
  const keyId = Math.floor(Math.random() * 10000);
  const key = `stress:cache:${keyId}`;

  const res = http.get(`${BASE_URL}/cache/get/${encodeURIComponent(key)}`);

  cacheGetDuration.add(res.timings.duration);

  if (res.status === 200) {
    const body = res.json();
    if (body.found) {
      cacheHits.add(1);
    } else {
      cacheMisses.add(1);
    }
  }

  check(res, {
    "cache get ok": (r) => r.status === 200 || r.status === 404,
  });
  // No sleep — pure throughput stress
}
