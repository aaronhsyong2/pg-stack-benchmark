import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Counter } from "k6/metrics";

const BASE_URL = __ENV.TARGET_URL || "http://host.docker.internal:3001";

const publishDuration = new Trend("publish_duration", true);
const consumeDuration = new Trend("consume_duration", true);
const messagesPublished = new Counter("messages_published");
const messagesConsumed = new Counter("messages_consumed");

const CHANNELS = ["orders", "notifications", "analytics", "audit", "events"];

export const options = {
  scenarios: {
    publishers: {
      executor: "constant-vus",
      vus: 50,
      duration: "60s",
      exec: "publish",
    },
    consumers: {
      executor: "constant-vus",
      vus: 25,
      duration: "60s",
      exec: "consume",
      startTime: "3s",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<2000"],
    http_req_failed: ["rate<0.05"],
  },
};

export function publish() {
  const channel = CHANNELS[Math.floor(Math.random() * CHANNELS.length)];

  const payload = JSON.stringify({
    channel: channel,
    message: {
      type: "event",
      source: `vu-${__VU}`,
      iteration: __ITER,
      data: { value: Math.random() * 100 },
      timestamp: Date.now(),
    },
  });

  const res = http.post(`${BASE_URL}/pubsub/publish`, payload, {
    headers: { "Content-Type": "application/json" },
  });

  publishDuration.add(res.timings.duration);
  if (res.status === 200) messagesPublished.add(1);
  check(res, { "publish 200": (r) => r.status === 200 });
  sleep(0.05);
}

export function consume() {
  const channel = CHANNELS[Math.floor(Math.random() * CHANNELS.length)];
  const since = new Date(Date.now() - 10000).toISOString();

  const res = http.get(
    `${BASE_URL}/pubsub/consume/${channel}?since=${encodeURIComponent(since)}`,
  );

  consumeDuration.add(res.timings.duration);

  if (res.status === 200) {
    const body = res.json();
    messagesConsumed.add(body.count);
  }

  check(res, { "consume 200": (r) => r.status === 200 });
  sleep(0.1);
}
