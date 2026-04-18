import { Router, Request, Response } from "express";
import { pool } from "../db/pool";

const router = Router();

const MODE = process.env.PG_MODE || "baseline";

// Search articles
router.get("/", async (req: Request, res: Response) => {
  const query = req.query.q as string;
  if (!query) {
    res.status(400).json({ error: "Missing query parameter 'q'" });
    return;
  }

  let result;

  if (MODE === "modded") {
    // Full-text search with tsvector + GIN index
    result = await pool.query(
      `SELECT id, title, ts_rank(search_vector, plainto_tsquery('english', $1)) AS rank
       FROM articles
       WHERE search_vector @@ plainto_tsquery('english', $1)
       ORDER BY rank DESC
       LIMIT 20`,
      [query],
    );
  } else {
    // Baseline: ILIKE pattern matching (no index optimization)
    result = await pool.query(
      `SELECT id, title
       FROM articles
       WHERE title ILIKE $1 OR body ILIKE $1
       ORDER BY id
       LIMIT 20`,
      [`%${query}%`],
    );
  }

  res.json({ results: result.rows, count: result.rows.length });
});

// Insert article (for seeding)
router.post("/", async (req: Request, res: Response) => {
  const { title, body } = req.body;

  let result;

  // In modded mode, the trigger auto-generates search_vector
  result = await pool.query(
    `INSERT INTO articles (title, body) VALUES ($1, $2) RETURNING id`,
    [title, body],
  );

  res.json({ id: result.rows[0].id });
});

export default router;
