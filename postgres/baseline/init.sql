-- Baseline PostgreSQL schema (vanilla, no extensions)

CREATE TABLE cache_entries (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    expires_at TIMESTAMPTZ
);

CREATE TABLE job_queue (
    id SERIAL PRIMARY KEY,
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_job_queue_status ON job_queue (status, created_at);

CREATE TABLE articles (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL
);

CREATE TABLE messages (
    id SERIAL PRIMARY KEY,
    channel TEXT NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_messages_channel ON messages (channel, created_at);

-- Seed articles for search benchmark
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

-- Analyze tables for query planner (match modded setup)
ANALYZE cache_entries;
ANALYZE job_queue;
ANALYZE articles;
ANALYZE messages;
