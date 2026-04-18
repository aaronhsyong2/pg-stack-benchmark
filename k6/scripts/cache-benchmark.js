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
    write_heavy: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "15s", target: 50 },
        { duration: "30s", target: 100 },
        { duration: "30s", target: 200 },
        { duration: "15s", target: 0 },
      ],
      exec: "cacheWrite",
    },
    read_heavy: {
      executor: "ramping-vus",
      startVUs: 0,
      startTime: "5s",
      stages: [
        { duration: "15s", target: 50 },
        { duration: "30s", target: 100 },
        { duration: "30s", target: 200 },
        { duration: "15s", target: 0 },
      ],
      exec: "cacheRead",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<2000"],
    http_req_failed: ["rate<0.10"],
  },
};

export function cacheWrite() {
  // Use bounded key space so readers can reliably hit cached entries
  const keyId = (__VU * 1000 + __ITER) % 5000;
  const key = `user:cache:${keyId}`;
  const payload = JSON.stringify({
    key: key,
    value: {
      userId: __VU,
      sessionId: __ITER,
      data: "x".repeat(256),
      timestamp: Date.now(),
    },
    ttl_seconds: 300,
  });

  const res = http.post(`${BASE_URL}/cache/set`, payload, {
    headers: { "Content-Type": "application/json" },
  });

  cacheSetDuration.add(res.timings.duration);
  check(res, { "cache set 200": (r) => r.status === 200 });
  sleep(0.1);
}

export function cacheRead() {
  // Read from the same bounded key space as writers
  const keyId = Math.floor(Math.random() * 5000);
  const key = `user:cache:${keyId}`;

  const res = http.get(`${BASE_URL}/cache/get/${encodeURIComponent(key)}`);

  cacheGetDuration.add(res.timings.duration);

  const body = res.json();
  if (body.found) {
    cacheHits.add(1);
  } else {
    cacheMisses.add(1);
  }

  check(res, {
    "cache get 200 or 404": (r) => r.status === 200 || r.status === 404,
  });
  sleep(0.1);
}
