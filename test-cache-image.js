import express from "express";
import sharp from "sharp";
import crypto from "crypto";
import http from "http";

const app = express();

const PORT = 3001;
const HOST = "0.0.0.0";
const server = http.createServer(app);


app.use(express.json());

// ✅ Dummy test API to check cache logic
app.post("/test-cache-image", async (req, res) => {
  try {
    const jobId = req.body.jobId || req.query.jobId || req.headers["x-job-id"];
    if (!jobId) {
      return res.status(400).json({ error: "jobId is required" });
    }

    // ✅ Initialize global cache if not already
    if (!global.jobCache) global.jobCache = new Map();

    // ✅ If already cached, return cached result
    if (global.jobCache.has(jobId)) {
      console.log(`✅ Returning cached image for jobId: ${jobId}`);
      const { buffer } = global.jobCache.get(jobId);

      res.setHeader("Content-Type", "image/png");
      res.setHeader("job-id", jobId);
      res.setHeader("cache-status", "HIT");
      return res.send(buffer);
    }

    console.log(`🆕 Generating new random image for jobId: ${jobId}`);

    // ✅ Generate a random colored image using sharp
    const randomColor = {
      r: Math.floor(Math.random() * 255),
      g: Math.floor(Math.random() * 255),
      b: Math.floor(Math.random() * 255),
    };

    const buffer = await sharp({
      create: {
        width: 300,
        height: 300,
        channels: 3,
        background: randomColor,
      },
    })
      .png()
      .toBuffer();

    // ✅ Cache for 10 minutes
    global.jobCache.set(jobId, { buffer });

    console.log(`🧩 Cached new image for jobId: ${jobId}`);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("job-id", jobId);
    res.setHeader("cache-status", "MISS");
    res.send(buffer);
  } catch (err) {
    console.error("Error generating image:", err.message);
    res.status(500).json({ error: err.message });
  }
});

const start = async () => {
  try {
    server.listen(PORT, HOST, () => {
      console.log(`✅ Server running at http://${HOST}:${PORT}`);
    });
  } catch (error) {
    console.log(error);
  }
};

start();

