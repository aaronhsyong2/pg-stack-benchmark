import http from "k6/http";
import { check, sleep } from "k6";
import { Trend } from "k6/metrics";

const BASE_URL = __ENV.TARGET_URL || "http://host.docker.internal:3001";

const cacheDuration = new Trend("combined_cache_duration", true);
const queueDuration = new Trend("combined_queue_duration", true);
const searchDuration = new Trend("combined_search_duration", true);
const pubsubDuration = new Trend("combined_pubsub_duration", true);

const SEARCH_TERMS = [
  "PostgreSQL",
  "Docker",
  "Kubernetes",
  "Redis",
  "indexing",
  "microservices",
  "event driven",
  "load balancing",
  "performance",
  "scaling",
];

const CHANNELS = ["orders", "notifications", "analytics"];

export const options = {
  scenarios: {
    cache_ops: {
      executor: "constant-vus",
      vus: 25,
      duration: "60s",
      exec: "cacheOps",
    },
    queue_ops: {
      executor: "constant-vus",
      vus: 15,
      duration: "60s",
      exec: "queueOps",
    },
    search_ops: {
      executor: "constant-vus",
      vus: 25,
      duration: "60s",
      exec: "searchOps",
    },
    pubsub_ops: {
      executor: "constant-vus",
      vus: 15,
      duration: "60s",
      exec: "pubsubOps",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<2000"],
    http_req_failed: ["rate<0.10"],
  },
};

export function cacheOps() {
  const key = `combined:${__VU}:${__ITER}`;

  // Write
  const setRes = http.post(
    `${BASE_URL}/cache/set`,
    JSON.stringify({
      key: key,
      value: { data: "x".repeat(128), ts: Date.now() },
      ttl_seconds: 120,
    }),
    { headers: { "Content-Type": "application/json" } },
  );
  cacheDuration.add(setRes.timings.duration);

  // Read
  const getRes = http.get(`${BASE_URL}/cache/get/${encodeURIComponent(key)}`);
  cacheDuration.add(getRes.timings.duration);

  check(setRes, { "cache set ok": (r) => r.status === 200 });
  check(getRes, {
    "cache get ok": (r) => r.status === 200 || r.status === 404,
  });
  sleep(0.1);
}

export function queueOps() {
  // Enqueue
  const enqRes = http.post(
    `${BASE_URL}/queue/enqueue`,
    JSON.stringify({ payload: { id: `${__VU}-${__ITER}`, ts: Date.now() } }),
    { headers: { "Content-Type": "application/json" } },
  );
  queueDuration.add(enqRes.timings.duration);

  // Dequeue
  const deqRes = http.post(`${BASE_URL}/queue/dequeue`, null, {
    headers: { "Content-Type": "application/json" },
  });
  queueDuration.add(deqRes.timings.duration);

  if (deqRes.status === 200) {
    const body = deqRes.json();
    if (body.job) {
      http.post(`${BASE_URL}/queue/complete/${body.job.id}`, null, {
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  check(enqRes, { "enqueue ok": (r) => r.status === 200 });
  check(deqRes, { "dequeue ok": (r) => r.status === 200 });
  sleep(0.1);
}

export function searchOps() {
  const term = SEARCH_TERMS[Math.floor(Math.random() * SEARCH_TERMS.length)];
  const res = http.get(`${BASE_URL}/search?q=${encodeURIComponent(term)}`);

  searchDuration.add(res.timings.duration);
  check(res, { "search ok": (r) => r.status === 200 });
  sleep(0.1);
}

export function pubsubOps() {
  const channel = CHANNELS[Math.floor(Math.random() * CHANNELS.length)];

  // Publish
  const pubRes = http.post(
    `${BASE_URL}/pubsub/publish`,
    JSON.stringify({
      channel: channel,
      message: { vu: __VU, iter: __ITER, ts: Date.now() },
    }),
    { headers: { "Content-Type": "application/json" } },
  );
  pubsubDuration.add(pubRes.timings.duration);

  // Consume
  const since = new Date(Date.now() - 5000).toISOString();
  const conRes = http.get(
    `${BASE_URL}/pubsub/consume/${channel}?since=${encodeURIComponent(since)}`,
  );
  pubsubDuration.add(conRes.timings.duration);

  check(pubRes, { "publish ok": (r) => r.status === 200 });
  check(conRes, { "consume ok": (r) => r.status === 200 });
  sleep(0.1);
}
