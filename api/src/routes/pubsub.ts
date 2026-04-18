import { Router, Request, Response } from "express";
import { pool } from "../db/pool";
import { Client } from "pg";

const router = Router();

const MODE = process.env.PG_MODE || "baseline";

const VALID_CHANNEL = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

// Publish a message
router.post("/publish", async (req: Request, res: Response) => {
  const { channel, message } = req.body;

  if (!channel || !VALID_CHANNEL.test(channel)) {
    res.status(400).json({ error: "Invalid channel name" });
    return;
  }

  if (MODE === "modded") {
    // Use LISTEN/NOTIFY + store in table for durability
    await pool.query("SELECT pg_notify($1, $2)", [
      channel,
      JSON.stringify(message),
    ]);
    await pool.query(
      `INSERT INTO messages (channel, payload, created_at) VALUES ($1, $2, NOW())`,
      [channel, JSON.stringify(message)],
    );
  } else {
    // Baseline: just insert into messages table (consumers poll)
    await pool.query(
      `INSERT INTO messages (channel, payload, created_at) VALUES ($1, $2, NOW())`,
      [channel, JSON.stringify(message)],
    );
  }

  res.json({ published: true });
});

// Consume messages (poll-based)
router.get("/consume/:channel", async (req: Request, res: Response) => {
  const channel = req.params.channel as string;

  if (!VALID_CHANNEL.test(channel)) {
    res.status(400).json({ error: "Invalid channel name" });
    return;
  }

  const since = (req.query.since as string) || new Date(0).toISOString();

  const result = await pool.query(
    `SELECT id, payload, created_at FROM messages
     WHERE channel = $1 AND created_at > $2
     ORDER BY created_at
     LIMIT 50`,
    [channel, since],
  );

  res.json({ messages: result.rows, count: result.rows.length });
});

// LISTEN endpoint (SSE for modded mode, poll for baseline)
router.get("/listen/:channel", async (req: Request, res: Response) => {
  const channel = req.params.channel as string;

  if (!VALID_CHANNEL.test(channel)) {
    res.status(400).json({ error: "Invalid channel name" });
    return;
  }

  if (MODE === "modded") {
    const client = new Client({
      host: process.env.PG_HOST || "localhost",
      port: parseInt(process.env.PG_PORT || "5432"),
      database: process.env.PG_DATABASE || "benchmark",
      user: process.env.PG_USER || "bench",
      password: process.env.PG_PASSWORD || "bench",
    });

    await client.connect();
    try {
      await client.query(`LISTEN ${channel}`);
    } catch (err) {
      await client.end();
      throw err;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });

    client.on("notification", (msg) => {
      res.write(`data: ${msg.payload}\n\n`);
    });

    req.on("close", async () => {
      try {
        await client.end();
      } catch (_) {
        // Connection already closed
      }
    });
  } else {
    // Baseline: single poll response
    const result = await pool.query(
      `SELECT id, payload, created_at FROM messages
       WHERE channel = $1
       ORDER BY created_at DESC
       LIMIT 10`,
      [channel],
    );
    res.json({ messages: result.rows });
  }
});

export default router;
