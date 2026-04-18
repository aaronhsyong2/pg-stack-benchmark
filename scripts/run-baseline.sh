#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
RESULTS_DIR="$PROJECT_DIR/results"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
TARGET_URL="http://host.docker.internal:3001"

mkdir -p "$RESULTS_DIR"

echo "=== PostgreSQL Baseline Benchmark ==="
echo "Target: $TARGET_URL"
echo "Timestamp: $TIMESTAMP"
echo ""

# Health check uses localhost (host machine), k6 uses host.docker.internal (inside container)
HEALTH_URL="http://localhost:3001"
echo "Checking API health..."
if ! curl -sf "$HEALTH_URL/health" > /dev/null 2>&1; then
  echo "ERROR: Baseline API not responding. Run 'docker compose up -d' first."
  exit 1
fi
echo "API healthy: $(curl -sf "$HEALTH_URL/health")"
echo ""

TESTS=("cache-benchmark" "queue-benchmark" "search-benchmark" "pubsub-benchmark" "combined-benchmark")

for test in "${TESTS[@]}"; do
  echo "--- Running: $test ---"
  docker run --rm \
    --add-host=host.docker.internal:host-gateway \
    -v "$PROJECT_DIR/k6/scripts:/scripts" \
    -v "$RESULTS_DIR:/results" \
    -e TARGET_URL="$TARGET_URL" \
    grafana/k6:0.57.0 run \
    --summary-export="/results/baseline_${test}_${TIMESTAMP}_summary.json" \
    "/scripts/${test}.js" || true
  echo ""
done

echo "=== Baseline benchmarks complete ==="
echo "Results saved to: $RESULTS_DIR/baseline_*_${TIMESTAMP}*.json"
