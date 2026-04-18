import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = __ENV.TARGET_URL || "http://host.docker.internal:3001";

const enqueueDuration = new Trend("enqueue_duration", true);
const dequeueDuration = new Trend("dequeue_duration", true);
const jobsEnqueued = new Counter("jobs_enqueued");
const jobsDequeued = new Counter("jobs_dequeued");
const emptyDequeues = new Counter("empty_dequeues");

export const options = {
  scenarios: {
    producers: {
      executor: "constant-vus",
      vus: 30,
      duration: "60s",
      exec: "enqueue",
    },
    consumers: {
      executor: "constant-vus",
      vus: 15,
      duration: "60s",
      exec: "dequeue",
      startTime: "3s",
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<2000"],
    http_req_failed: ["rate<0.10"],
  },
};

export function enqueue() {
  const payload = JSON.stringify({
    payload: {
      type: "process_order",
      orderId: `${__VU}-${__ITER}`,
      amount: Math.random() * 1000,
      timestamp: Date.now(),
    },
  });

  const res = http.post(`${BASE_URL}/queue/enqueue`, payload, {
    headers: { "Content-Type": "application/json" },
  });

  enqueueDuration.add(res.timings.duration);
  if (res.status === 200) jobsEnqueued.add(1);
  check(res, { "enqueue 200": (r) => r.status === 200 });
  sleep(0.05);
}

export function dequeue() {
  const res = http.post(`${BASE_URL}/queue/dequeue`, null, {
    headers: { "Content-Type": "application/json" },
  });

  dequeueDuration.add(res.timings.duration);

  if (res.status === 200) {
    const body = res.json();
    if (body.job) {
      jobsDequeued.add(1);
      // Complete the job
      http.post(`${BASE_URL}/queue/complete/${body.job.id}`, null, {
        headers: { "Content-Type": "application/json" },
      });
    } else {
      emptyDequeues.add(1);
    }
  }

  check(res, { "dequeue 200": (r) => r.status === 200 });
  sleep(0.05);
}
