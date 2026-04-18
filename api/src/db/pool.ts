import { Pool } from "pg";

export const pool = new Pool({
  host: process.env.PG_HOST || "localhost",
  port: parseInt(process.env.PG_PORT || "5432"),
  database: process.env.PG_DATABASE || "benchmark",
  user: process.env.PG_USER || "bench",
  password: process.env.PG_PASSWORD || "bench",
  max: 20,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

pool.on("error", (err) => {
  console.error("Unexpected idle client error:", err.message);
});
