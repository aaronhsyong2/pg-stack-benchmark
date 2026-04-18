import express, { Request, Response, NextFunction } from "express";
import cacheRoutes from "./routes/cache";
import queueRoutes from "./routes/queue";
import searchRoutes from "./routes/search";
import pubsubRoutes from "./routes/pubsub";
import healthRoutes from "./routes/health";

const app = express();
const PORT = parseInt(process.env.PORT || "3000");

app.use(express.json());

app.use("/health", healthRoutes);
app.use("/cache", cacheRoutes);
app.use("/queue", queueRoutes);
app.use("/search", searchRoutes);
app.use("/pubsub", pubsubRoutes);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `API running on port ${PORT} | mode: ${process.env.PG_MODE || "baseline"}`,
  );
});
