import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Counter } from "k6/metrics";

const BASE_URL = __ENV.TARGET_URL || "http://host.docker.internal:3001";

const searchDuration = new Trend("search_duration", true);
const searchResults = new Counter("search_results_total");

const SEARCH_TERMS = [
  "PostgreSQL", "Docker", "Kubernetes", "Redis", "RabbitMQ",
  "Elasticsearch", "indexing", "microservices", "event driven",
  "load balancing", "performance tuning", "cache invalidation",
  "horizontal scaling", "circuit breakers", "query planning",
  "distributed tracing", "container", "orchestration", "throughput",
  "parallel processing",
];

export const options = {
  scenarios: {
    search_stress: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "15s", target: 100 },
        { duration: "15s", target: 300 },
        { duration: "30s", target: 500 },
        { duration: "15s", target: 500 },
        { duration: "15s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<5000"],
    http_req_failed: ["rate<0.20"],
  },
};

export default function () {
  const term = SEARCH_TERMS[Math.floor(Math.random() * SEARCH_TERMS.length)];

  const res = http.get(
    `${BASE_URL}/search?q=${encodeURIComponent(term)}`
  );

  searchDuration.add(res.timings.duration);

  if (res.status === 200) {
    const body = res.json();
    searchResults.add(body.count);
  }

  check(res, {
    "search 200": (r) => r.status === 200,
    "has results": (r) => r.status === 200 && r.json().count > 0,
  });
  // No sleep — pure throughput stress
}
