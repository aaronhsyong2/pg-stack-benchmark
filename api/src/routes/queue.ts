import { Router, Request, Response } from "express";
import { pool } from "../db/pool";

const router = Router();

// Enqueue a job
router.post("/enqueue", async (req: Request, res: Response) => {
  const { payload } = req.body;

  const result = await pool.query(
    `INSERT INTO job_queue (payload, status, created_at)
     VALUES ($1, 'pending', NOW())
     RETURNING id`,
    [JSON.stringify(payload)]
  );

  res.json({ id: result.rows[0].id });
});

// Dequeue a job (SKIP LOCKED for fair concurrent access)
router.post("/dequeue", async (_req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const result = await client.query(
      `SELECT id, payload FROM job_queue
       WHERE status = 'pending'
       ORDER BY created_at
       FOR UPDATE SKIP LOCKED
       LIMIT 1`
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      res.json({ job: null });
      return;
    }

    const job = result.rows[0];

    await client.query(
      `UPDATE job_queue SET status = 'processing' WHERE id = $1`,
      [job.id]
    );

    await client.query("COMMIT");
    res.json({ job: { id: job.id, payload: job.payload } });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// Complete a job
router.post("/complete/:id", async (req: Request, res: Response) => {
  await pool.query(
    `UPDATE job_queue SET status = 'completed' WHERE id = $1`,
    [req.params.id]
  );
  res.json({ completed: true });
});

export default router;
