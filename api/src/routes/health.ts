import { Router, Request, Response } from "express";
import { pool } from "../db/pool";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      "SELECT NOW() as time, current_database() as db"
    );
    res.json({
      status: "ok",
      mode: process.env.PG_MODE || "baseline",
      database: result.rows[0].db,
      time: result.rows[0].time,
    });
  } catch (err) {
    res.status(500).json({ status: "error", error: String(err) });
  }
});

export default router;
