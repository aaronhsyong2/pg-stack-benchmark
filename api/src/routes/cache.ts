import { Router, Request, Response } from "express";
import { pool } from "../db/pool";

const router = Router();

// SET cache entry
router.post("/set", async (req: Request, res: Response) => {
  const { key, value, ttl_seconds } = req.body;
  const expiresAt = ttl_seconds
    ? new Date(Date.now() + ttl_seconds * 1000).toISOString()
    : null;

  const result = await pool.query(
    `INSERT INTO cache_entries (key, value, expires_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (key) DO UPDATE SET value = $2, expires_at = $3
     RETURNING key`,
    [key, JSON.stringify(value), expiresAt]
  );

  res.json({ key: result.rows[0].key });
});

// GET cache entry
router.get("/get/:key", async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT value FROM cache_entries
     WHERE key = $1 AND (expires_at IS NULL OR expires_at > NOW())`,
    [req.params.key]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ found: false });
    return;
  }

  res.json({ found: true, value: result.rows[0].value });
});

// DELETE cache entry
router.delete("/del/:key", async (req: Request, res: Response) => {
  await pool.query("DELETE FROM cache_entries WHERE key = $1", [req.params.key]);
  res.json({ deleted: true });
});

export default router;
