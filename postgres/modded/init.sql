-- Modded PostgreSQL schema (with extensions and optimizations)

-- Enable extensions
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- UNLOGGED cache table (skips WAL for near-in-memory write performance)
CREATE UNLOGGED TABLE cache_entries (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    expires_at TIMESTAMPTZ
);
CREATE INDEX idx_cache_expires ON cache_entries (expires_at) WHERE expires_at IS NOT NULL;

-- Job queue with partial index for SKIP LOCKED pattern
CREATE TABLE job_queue (
    id SERIAL PRIMARY KEY,
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Partial index: only index pending jobs (smaller, faster scans)
CREATE INDEX idx_job_queue_pending ON job_queue (created_at) WHERE status = 'pending';

-- Articles with full-text search vector
CREATE TABLE articles (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    search_vector tsvector
);
CREATE INDEX idx_articles_search ON articles USING GIN (search_vector);
CREATE INDEX idx_articles_trgm ON articles USING GIN (title gin_trgm_ops);

-- Messages with optimized pub/sub support
CREATE TABLE messages (
    id SERIAL PRIMARY KEY,
    channel TEXT NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_messages_channel ON messages (channel, created_at);

-- Auto-update search_vector on INSERT/UPDATE via trigger
CREATE OR REPLACE FUNCTION articles_search_trigger() RETURNS trigger AS $$
BEGIN
    NEW.search_vector := to_tsvector('english', COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.body, ''));
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_articles_search
    BEFORE INSERT OR UPDATE ON articles
    FOR EACH ROW
    EXECUTE FUNCTION articles_search_trigger();

-- Auto-notify on message insert (powers LISTEN/NOTIFY pub/sub)
CREATE OR REPLACE FUNCTION notify_message() RETURNS trigger AS $$
BEGIN
    PERFORM pg_notify(NEW.channel, NEW.payload::text);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_notify_message
    AFTER INSERT ON messages
    FOR EACH ROW
    EXECUTE FUNCTION notify_message();

-- Schedule cache cleanup via pg_cron (every 5 minutes)
SELECT cron.schedule('cache-cleanup', '*/5 * * * *',
    $$DELETE FROM cache_entries WHERE expires_at IS NOT NULL AND expires_at < NOW()$$
);

-- Schedule queue cleanup via pg_cron (every minute during benchmarks)
SELECT cron.schedule('queue-cleanup', '* * * * *',
    $$DELETE FROM job_queue WHERE status = 'completed' AND created_at < NOW() - INTERVAL '2 minutes'$$
);

-- Seed articles (trigger auto-generates search_vector)
INSERT INTO articles (title, body)
SELECT
    'Article ' || i || ' about ' || (
        CASE (i % 10)
            WHEN 0 THEN 'PostgreSQL performance tuning and optimization'
            WHEN 1 THEN 'Docker containerization best practices'
            WHEN 2 THEN 'Kubernetes orchestration patterns'
            WHEN 3 THEN 'Redis caching strategies and patterns'
            WHEN 4 THEN 'Message queue architecture with RabbitMQ'
            WHEN 5 THEN 'Full text search with Elasticsearch'
            WHEN 6 THEN 'Database indexing and query planning'
            WHEN 7 THEN 'Microservices communication patterns'
            WHEN 8 THEN 'Event driven architecture fundamentals'
            WHEN 9 THEN 'Load balancing and horizontal scaling'
        END
    ),
    'This is a detailed article about ' || (
        CASE (i % 10)
            WHEN 0 THEN 'PostgreSQL performance tuning including shared buffers, work memory, and connection pooling. Learn how to optimize your database for high throughput workloads.'
            WHEN 1 THEN 'Docker containerization covering multi-stage builds, layer caching, security scanning, and production deployment strategies for modern applications.'
            WHEN 2 THEN 'Kubernetes orchestration including pod scheduling, service mesh, horizontal pod autoscaling, and cluster management best practices.'
            WHEN 3 THEN 'Redis caching with TTL management, cache invalidation strategies, pub/sub messaging, and Redis Cluster configuration for high availability.'
            WHEN 4 THEN 'Message queue architecture using RabbitMQ with exchange types, routing patterns, dead letter queues, and consumer acknowledgment strategies.'
            WHEN 5 THEN 'Full text search implementation with Elasticsearch covering analyzers, tokenizers, relevance scoring, and distributed search across shards.'
            WHEN 6 THEN 'Database indexing strategies including B-tree, hash, GiST, and GIN indexes. Query planning with EXPLAIN ANALYZE and index selection.'
            WHEN 7 THEN 'Microservices communication using REST, gRPC, and event-driven patterns. Service discovery, circuit breakers, and distributed tracing.'
            WHEN 8 THEN 'Event driven architecture with CQRS, event sourcing, saga patterns, and eventual consistency in distributed systems.'
            WHEN 9 THEN 'Load balancing algorithms including round robin, least connections, weighted routing, and health check configurations for production traffic.'
        END
    ) || ' Additional content with keywords: benchmark, performance, scalability, reliability, monitoring, observability, latency, throughput, concurrency, parallel processing. Article number ' || i || '.'
FROM generate_series(1, 10000) AS i;

-- Analyze tables so the query planner has accurate statistics
ANALYZE cache_entries;
ANALYZE job_queue;
ANALYZE articles;
ANALYZE messages;
