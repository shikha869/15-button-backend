import express from "express";
import multer from "multer";
import fs from "fs";
import crypto from "crypto";
import sharp from "sharp";

const app = express();
const upload = multer({ dest: "uploads/" });

if (!global.jobCache) global.jobCache = new Map();

// ✅ Mock Dog Analyzer (instead of real AI)
async function analyzeDogImage(path) {
  return { isDog: true, size: "medium" }; // Always valid for testing
}

// ===========================
// 🚀 TEST API 1: /dog-with-cloth
// ===========================
// app.post("/dog-with-cloth", upload.array("images", 2), async (req, res) => {
//   try {
//     const jobId = req.body.jobId;
//     if (!jobId) return res.status(400).json({ error: "jobId is required" });
//     if (!req.files || req.files.length !== 2)
//       return res.status(400).json({ error: "Both dog and cloth images are required" });

//     global.jobCache.set(jobId, { status: "pending" });

//     const dogBuffer = fs.readFileSync(req.files[0].path);
//     const clothBuffer = fs.readFileSync(req.files[1].path);

//     // Create unique hash based on both images
//     const hash = crypto.createHash("sha256").update(dogBuffer).update(clothBuffer).digest("hex");
//     const cacheKey = `img-${hash}`;

//     // ✅ Return cached result if exists
//     if (global.jobCache.has(cacheKey)) {
//       const cached = global.jobCache.get(cacheKey);
//       global.jobCache.set(jobId, cached);
//       return res.json({ jobId, status: "completed", message: "Result already cached" });
//     }

//     const { isDog, size: DogSize } = await analyzeDogImage(req.files[0].path);
//     if (!isDog) {
//       req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
//       global.jobCache.set(jobId, { status: "failed", error: "Invalid dog image" });
//       return res.status(400).json({ jobId, status: "failed", error: "Invalid dog image" });
//     }

//     const { width, height } = await sharp(req.files[0].path).metadata();

//     // ✅ Instead of OpenAI, generate a fake placeholder image
//     const buffer = await sharp({
//       create: {
//         width: width || 512,
//         height: height || 512,
//         channels: 3,
//         background: { r: 200, g: 255, b: 200 } // light green
//       }
//     })
//       .png()
//       .toBuffer();

//     // ✅ Save in cache
//     const result = {
//       status: "completed",
//       buffer,
//       DogSize,
//       contentType: "image/png",
//       headers: {
//         "Content-Type": "image/png",
//         "suggested-cloth-size": DogSize,
//       },
//     };

//     global.jobCache.set(cacheKey, result);
//     global.jobCache.set(jobId, result);

//     console.log(`🧠 Job ${jobId} saved in memory`);
//     // res.json({ jobId, status: "completed", message: "Mock image generated successfully" });
//     res.send(buffer);


//     // Cleanup
//     req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
//   } catch (err) {
//     console.error("❌ Error:", err.message);
//     global.jobCache.set(req.body.jobId, { status: "failed", error: err.message });
//     res.status(500).json({ jobId: req.body.jobId, status: "failed", error: err.message });
//   }
// });

app.post("/dog-with-cloth1", upload.array("images", 2), async (req, res) => {
  try {
    const jobId = req.body.jobId;
    if (!jobId) return res.status(400).json({ error: "jobId is required" });
    if (!req.files || req.files.length !== 2)
      return res.status(400).json({ error: "Both dog and cloth images are required" });

    // Set job as pending in cache
    global.jobCache.set(jobId, { status: "pending" });

    // Read both image files
    const dogBuffer = fs.readFileSync(req.files[0].path);
    const clothBuffer = fs.readFileSync(req.files[1].path);

    // Create unique hash for caching
    const hash = crypto.createHash("sha256").update(dogBuffer).update(clothBuffer).digest("hex");
    const cacheKey = `img-${hash}`;

    // ✅ Return cached result if available
    if (global.jobCache.has(cacheKey)) {
      console.log(`✅ Returning cached result for key: ${cacheKey}`);
      const jobData = global.jobCache.get(cacheKey);
      global.jobCache.set(jobId, jobData); // Link same result to this jobId

      res.setHeader("Content-Type", "image/png");
      res.setHeader("suggested-cloth-size", jobData.DogSize || "Unknown");
      res.setHeader("job-id", jobId);
      return res.send(jobData.buffer);
    }

    // 🧠 Fake AI processing (for testing without OpenAI)
    // Instead of calling OpenAI API, just merge both images
    const { width, height } = await sharp(req.files[0].path).metadata();
    const mergedPath = `uploads/merged_${Date.now()}.png`;

    await sharp(req.files[0].path)
      .composite([{ input: req.files[1].path, gravity: "center", blend: "over" }])
      .resize(width, height)
      .png()
      .toFile(mergedPath);

    const buffer = fs.readFileSync(mergedPath);
    const DogSize = "Medium"; // Dummy data for testing

    // ✅ Save final result in cache
    const result = {
      status: "completed",
      buffer,
      DogSize,
      contentType: "image/png",
      headers: {
        "Content-Type": "image/png",
        "suggested-cloth-size": DogSize,
      },
    };

    global.jobCache.set(cacheKey, result);
    global.jobCache.set(jobId, result);

    console.log(`🧠 Job ${jobId} processed and saved in memory`);

    // ✅ Return image directly for verification
    res.setHeader("Content-Type", "image/png");
    res.setHeader("suggested-cloth-size", DogSize);
    res.setHeader("job-id", jobId);
    res.send(buffer);

    // Cleanup temporary files
    req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    if (fs.existsSync(mergedPath)) fs.unlinkSync(mergedPath);

  } catch (err) {
    console.error("❌ Error:", err.message);
    global.jobCache.set(req.body.jobId, { status: "failed", error: err.message });
    res.status(500).json({ jobId: req.body.jobId, status: "failed", error: err.message });
  }
});


// ===========================
// 🚀 TEST API 2: /job-status/:jobId
// ===========================
app.get("/job-status/:jobId", (req, res) => {
  const { jobId } = req.params;

  if (!global.jobCache || !global.jobCache.has(jobId)) {
    return res.status(404).json({ error: "Job not found" });
  }

  const jobData = global.jobCache.get(jobId);

  if (jobData.status === "pending") {
    return res.json({ jobId, status: "pending" });
  }

  if (jobData.status === "failed") {
    return res.status(500).json({ jobId, status: "failed", error: jobData.error });
  }

  if (jobData.status === "completed") {
    res.setHeader("Content-Type", jobData.contentType);
    res.setHeader("suggested-cloth-size", jobData.DogSize);
    res.setHeader("Access-Control-Expose-Headers", "suggested-cloth-size");
    return res.send(jobData.buffer);
  }
});

// ===========================
// 🚀 Run Server
// ===========================
app.listen(3001, () => console.log("✅ Test server running on port 3001"));
