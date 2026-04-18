#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
RESULTS_DIR="$(dirname "$SCRIPT_DIR")/results"

echo "=== PostgreSQL Benchmark Comparison ==="
echo ""

# Find the latest baseline and modded summary files
TESTS=("cache-benchmark" "queue-benchmark" "search-benchmark" "pubsub-benchmark" "combined-benchmark")

printf "%-25s | %-15s | %-15s | %-15s | %-15s | %-10s\n" \
  "Test" "Baseline p95" "Modded p95" "Baseline RPS" "Modded RPS" "Winner"
printf "%s\n" "$(printf '=%.0s' {1..105})"

for test in "${TESTS[@]}"; do
  BASELINE=$(ls -t "$RESULTS_DIR"/baseline_${test}_*_summary.json 2>/dev/null | head -1)
  MODDED=$(ls -t "$RESULTS_DIR"/modded_${test}_*_summary.json 2>/dev/null | head -1)

  if [[ -z "$BASELINE" || -z "$MODDED" ]]; then
    printf "%-25s | %-15s | %-15s | %-15s | %-15s | %-10s\n" \
      "$test" "MISSING" "MISSING" "-" "-" "-"
    continue
  fi

  # Extract p95 latency (ms)
  B_P95=$(jq -r '.metrics.http_req_duration["p(95)"] // "N/A"' "$BASELINE" 2>/dev/null || echo "N/A")
  M_P95=$(jq -r '.metrics.http_req_duration["p(95)"] // "N/A"' "$MODDED" 2>/dev/null || echo "N/A")

  # Extract requests per second
  B_RPS=$(jq -r '.metrics.http_reqs.rate // "N/A"' "$BASELINE" 2>/dev/null || echo "N/A")
  M_RPS=$(jq -r '.metrics.http_reqs.rate // "N/A"' "$MODDED" 2>/dev/null || echo "N/A")

  # Determine winner (lower p95 is better)
  WINNER="-"
  if [[ "$B_P95" != "N/A" && "$M_P95" != "N/A" ]]; then
    WINNER=$(echo "$B_P95 $M_P95" | awk '{if ($1 < $2) print "Baseline"; else if ($2 < $1) print "Modded"; else print "Tie"}')
  fi

  # Format numbers
  B_P95_FMT=$(echo "$B_P95" | awk '{if ($1+0 == $1) printf "%.2f ms", $1; else print $1}')
  M_P95_FMT=$(echo "$M_P95" | awk '{if ($1+0 == $1) printf "%.2f ms", $1; else print $1}')
  B_RPS_FMT=$(echo "$B_RPS" | awk '{if ($1+0 == $1) printf "%.1f/s", $1; else print $1}')
  M_RPS_FMT=$(echo "$M_RPS" | awk '{if ($1+0 == $1) printf "%.1f/s", $1; else print $1}')

  printf "%-25s | %-15s | %-15s | %-15s | %-15s | %-10s\n" \
    "$test" "$B_P95_FMT" "$M_P95_FMT" "$B_RPS_FMT" "$M_RPS_FMT" "$WINNER"
done

echo ""
echo "=== Detailed Metrics ==="
echo ""

for test in "${TESTS[@]}"; do
  BASELINE=$(ls -t "$RESULTS_DIR"/baseline_${test}_*_summary.json 2>/dev/null | head -1)
  MODDED=$(ls -t "$RESULTS_DIR"/modded_${test}_*_summary.json 2>/dev/null | head -1)

  if [[ -z "$BASELINE" || -z "$MODDED" ]]; then
    continue
  fi

  echo "--- $test ---"
  echo ""
  printf "%-10s | %-12s | %-12s | %-12s | %-12s | %-12s | %-12s\n" \
    "Mode" "p50" "p90" "p95" "p99" "avg" "req/s"

  for mode in "baseline" "modded"; do
    if [[ "$mode" == "baseline" ]]; then FILE="$BASELINE"; else FILE="$MODDED"; fi

    P50=$(jq -r '.metrics.http_req_duration.med // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.2f", $1; else print $1}')
    P90=$(jq -r '.metrics.http_req_duration.values["p(90)"] // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.2f", $1; else print $1}')
    P95=$(jq -r '.metrics.http_req_duration["p(95)"] // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.2f", $1; else print $1}')
    P99=$(jq -r '.metrics.http_req_duration.values["p(99)"] // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.2f", $1; else print $1}')
    AVG=$(jq -r '.metrics.http_req_duration.avg // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.2f", $1; else print $1}')
    RPS=$(jq -r '.metrics.http_reqs.rate // "N/A"' "$FILE" | awk '{if ($1+0 == $1) printf "%.1f", $1; else print $1}')

    printf "%-10s | %-12s | %-12s | %-12s | %-12s | %-12s | %-12s\n" \
      "$mode" "${P50}ms" "${P90}ms" "${P95}ms" "${P99}ms" "${AVG}ms" "${RPS}/s"
  done
  echo ""
done
