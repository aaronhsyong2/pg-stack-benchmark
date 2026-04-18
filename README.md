# PostgreSQL Stack Replacement Benchmark

Benchmarks comparing vanilla PostgreSQL against PostgreSQL with optimized features (UNLOGGED tables, tsvector + GIN indexes, SKIP LOCKED with partial indexes, LISTEN/NOTIFY triggers, pg_cron).

Inspired by ["I replaced my entire stack with Postgres..."](https://www.youtube.com/watch?v=TdondBmyNXc) by The Coding Gopher.

## Results Summary

### Phase 1: Moderate Load (100-200 VUs)

| Benchmark | Baseline p95 | Modded p95 | Winner |
|-----------|-------------|-----------|--------|
| Cache (UNLOGGED vs regular) | 6.00ms | 5.24ms | Modded (+13%) |
| Queue (partial index + SKIP LOCKED) | 5.01ms | 5.28ms | ~Tie |
| Search (tsvector + GIN vs ILIKE) | 101.83ms | 10.39ms | **Modded (10x)** |
| Pub/Sub (LISTEN/NOTIFY vs poll) | 6.04ms | 4.80ms | Modded (+20%) |
| Combined (all at once) | 5.24ms | 6.05ms | ~Tie |

### Phase 2: High-Concurrency Stress (500-1000 VUs, no sleep)

| Benchmark | Baseline p95 | Modded p95 | Baseline RPS | Modded RPS |
|-----------|-------------|-----------|-------------|-----------|
| Cache Stress | 143.23ms | 126.39ms | 7,663/s | 8,062/s |
| Search Stress | **1,000ms** | **395.98ms** | 558/s | **1,441/s** |

## Architecture

```
┌─────────┐     ┌──────────────────────┐     ┌─────────────────┐
│   k6    │────>│  Express API         │────>│  PG Baseline    │
│  (JS)   │     │  (TypeScript)        │     │  (regular tbl)  │
│         │     │  :3001 (baseline)    │     │                 │
│         │────>│  :3002 (modded)      │────>│  PG Modded      │
└─────────┘     └──────────────────────┘     │  (UNLOGGED,     │
                                             │   tsvector,     │
                                             │   pg_cron)      │
                                             └─────────────────┘
```

- **Same Express API image** for both — differentiated by `PG_MODE` env var
- **Same postgresql.conf tuning** for both — only features differ (fair comparison)
- **Fixed resource constraints** — 2 CPU, 2GB RAM per PostgreSQL container
- **10,000 seeded articles** for search benchmarks

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose)
- ~4GB free RAM (2GB per PG container)
- `jq` (for the compare script)
- `curl` (for health checks)

## Quick Start

```bash
# 1. Start both PostgreSQL stacks
docker compose up -d --build

# 2. Verify both APIs are healthy
curl http://localhost:3001/health   # baseline
curl http://localhost:3002/health   # modded

# 3. Run Phase 1 benchmarks (moderate load, ~5 min each)
./scripts/run-baseline.sh
./scripts/run-modded.sh

# 4. Compare results
./scripts/compare-results.sh

# 5. Clean up
docker compose down -v
```

## Running Individual Tests

You can run a single benchmark directly with Docker:

```bash
# Run a specific test against baseline (port 3001)
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -e TARGET_URL="http://host.docker.internal:3001" \
  grafana/k6:0.57.0 run /scripts/cache-benchmark.js

# Run the same test against modded (port 3002)
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -e TARGET_URL="http://host.docker.internal:3002" \
  grafana/k6:0.57.0 run /scripts/search-benchmark.js
```

## Running Phase 2 (Stress Tests)

Phase 2 uses higher concurrency (500-1000 VUs) with no sleep between requests:

```bash
# Make sure containers are running
docker compose up -d

# Cache stress — baseline
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -v ./results:/results \
  -e TARGET_URL="http://host.docker.internal:3001" \
  grafana/k6:0.57.0 run \
  --summary-export="/results/p2_baseline_cache-stress_summary.json" \
  /scripts/cache-stress.js

# Cache stress — modded
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -v ./results:/results \
  -e TARGET_URL="http://host.docker.internal:3002" \
  grafana/k6:0.57.0 run \
  --summary-export="/results/p2_modded_cache-stress_summary.json" \
  /scripts/cache-stress.js

# Search stress — baseline
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -v ./results:/results \
  -e TARGET_URL="http://host.docker.internal:3001" \
  grafana/k6:0.57.0 run \
  --summary-export="/results/p2_baseline_search-stress_summary.json" \
  /scripts/search-stress.js

# Search stress — modded
docker run --rm \
  --add-host=host.docker.internal:host-gateway \
  -v ./k6/scripts:/scripts \
  -v ./results:/results \
  -e TARGET_URL="http://host.docker.internal:3002" \
  grafana/k6:0.57.0 run \
  --summary-export="/results/p2_modded_search-stress_summary.json" \
  /scripts/search-stress.js
```

## Available Test Scripts

| Script | VUs | Duration | What it tests |
|--------|-----|----------|---------------|
| `cache-benchmark.js` | 200+200 | 90s | UNLOGGED table vs regular table (SET/GET) |
| `queue-benchmark.js` | 30+15 | 60s | SKIP LOCKED with partial index vs full index |
| `search-benchmark.js` | 100 | 90s | tsvector + GIN vs ILIKE '%term%' |
| `pubsub-benchmark.js` | 50+25 | 60s | INSERT + pg_notify trigger vs INSERT only |
| `combined-benchmark.js` | 80 total | 60s | All workloads simultaneously |
| `cache-stress.js` | 500+500 | 90s | High-concurrency cache stress |
| `search-stress.js` | 500 | 90s | High-concurrency search stress |

## What's Being Compared

### Baseline (vanilla PostgreSQL 17)
- Regular tables with standard B-tree indexes
- `ILIKE '%term%'` for text search (sequential scan)
- Composite index on job queue `(status, created_at)`
- Poll-based message consumption

### Modded (PostgreSQL 17 with features)
- `CREATE UNLOGGED TABLE` for cache (skips WAL)
- `tsvector` column + `GIN` index for full-text search
- Partial index `WHERE status = 'pending'` on job queue
- `LISTEN/NOTIFY` via trigger on message insert
- `pg_cron` for scheduled cache/queue cleanup
- `pg_trgm` extension for fuzzy search

### Equalized Configuration
Both instances run identical `postgresql.conf` settings:
- `shared_buffers = 512MB`
- `work_mem = 16MB`
- `effective_cache_size = 1536MB`
- `random_page_cost = 1.1`
- `effective_io_concurrency = 200`
- `max_connections = 200`

This ensures results reflect feature impact, not configuration tuning.

## API Endpoints

The Express API exposes identical endpoints for both modes:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check (mode, DB connection) |
| `/cache/set` | POST | Set cache entry `{key, value, ttl_seconds}` |
| `/cache/get/:key` | GET | Get cache entry by key |
| `/cache/del/:key` | DELETE | Delete cache entry |
| `/queue/enqueue` | POST | Add job `{payload}` |
| `/queue/dequeue` | POST | Claim next pending job (SKIP LOCKED) |
| `/queue/complete/:id` | POST | Mark job as completed |
| `/search?q=term` | GET | Search articles (ILIKE or tsvector) |
| `/search` | POST | Insert article `{title, body}` |
| `/pubsub/publish` | POST | Publish message `{channel, message}` |
| `/pubsub/consume/:channel` | GET | Poll messages `?since=ISO8601` |
| `/pubsub/listen/:channel` | GET | SSE stream (modded only) |

## Project Structure

```
pg-stack-benchmark/
├── docker-compose.yml              # Both PG instances + API containers
├── api/
│   ├── Dockerfile                  # Multi-stage Node.js build
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                # Express entry point + error handler
│       ├── db/pool.ts              # PG connection pool
│       └── routes/
│           ├── cache.ts            # Cache SET/GET/DELETE
│           ├── queue.ts            # Enqueue/Dequeue/Complete
│           ├── search.ts           # Full-text search (mode-aware)
│           ├── pubsub.ts           # Publish/Consume/Listen
│           └── health.ts           # Health check
├── postgres/
│   ├── baseline/
│   │   └── init.sql                # Vanilla schema + seed data
│   └── modded/
│       ├── Dockerfile              # PG17 + pg_cron extension
│       ├── init.sql                # UNLOGGED, tsvector, triggers, pg_cron
│       └── postgresql.conf         # Tuned settings
├── k6/scripts/                     # k6 load test scripts (JS)
│   ├── cache-benchmark.js
│   ├── queue-benchmark.js
│   ├── search-benchmark.js
│   ├── pubsub-benchmark.js
│   ├── combined-benchmark.js
│   ├── cache-stress.js             # Phase 2 stress test
│   └── search-stress.js            # Phase 2 stress test
├── scripts/
│   ├── run-baseline.sh             # Run all Phase 1 tests on baseline
│   ├── run-modded.sh               # Run all Phase 1 tests on modded
│   └── compare-results.sh          # Side-by-side comparison table
└── results/                        # k6 summary JSON output
```

## Troubleshooting

**Docker containers won't start:**
```bash
docker compose down -v   # Remove volumes and start fresh
docker compose up -d --build
```

**k6 can't connect to API:**
- Ensure `--add-host=host.docker.internal:host-gateway` is passed to `docker run`
- Verify APIs are healthy: `curl http://localhost:3001/health`

**Results show N/A:**
- k6 0.57.0 uses a flat JSON structure. The compare script expects this format.
- Ensure you're using `grafana/k6:0.57.0`, not `:latest`

**Want to adjust VU counts:**
- Edit the `options.scenarios` block in any k6 script
- Higher VUs = more realistic stress but needs more host resources

## License

MIT
