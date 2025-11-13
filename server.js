import express from "express";
import multer from "multer";
import fs from "fs";
import dotenv from "dotenv";
import FormData from "form-data";
import axios from "axios";
import http from "http"
import cors from "cors"
import OpenAI from "openai";
import sharp from "sharp";
import crypto from "crypto";


dotenv.config();
const app = express();
const key = process.env.OPENAI_API_KEY;

if (!global.jobCache) global.jobCache = new Map();

const PORT = 3001;
const HOST = "0.0.0.0";

const server = http.createServer(app);

// app.use(cors({ origin: "*" }));
app.use(cors({
  origin: "*",
  exposedHeaders: ["suggested-cloth-size"] // allow frontend to read this header
}));


const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

if (!global.jobCache) global.jobCache = new Map();

// async function detectDogInImage(filePath) {
//   // Uses OpenAI vision to check if the image contains a dog
//   const imageBuffer = fs.readFileSync(filePath);
//   const b64 = imageBuffer.toString("base64");
//   try {
//     const response = await axios.post(
//       "https://api.openai.com/v1/chat/completions",
//       {
//         model: "gpt-4o-mini",
//         messages: [
//           {
//             role: "user",
//             content: [
//               { type: "text", text: "Does this image contain a dog? Reply only true or false." },
//               { type: "image_url", image_url: { url: `data:image/png;base64,${b64}` } }
//             ]
//           }
//         ],
//         temperature: 0
//       },
//       {
//         headers: {
//           Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
//           "Content-Type": "application/json"
//         }
//       }
//     );
//     const answer = response.data.choices?.[0]?.message?.content?.trim().toLowerCase();
//     return answer === "true" || answer === "yes";
//   } catch (e) {
//     return false;
//   }
// }

// ✅ Unified function: detect dog presence + estimate size
async function analyzeDogImage(filePath) {
  const imageBuffer = fs.readFileSync(filePath);
  const b64 = imageBuffer.toString("base64");

  try {
    const response = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o-mini",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `
You are an expert animal image analyzer.
1. Check if the image contains a dog.
2. If yes, estimate its approximate size category: small, medium, or large.
3. Reply in JSON format only, like this:
{"isDog": true, "size": "medium"}.
If not a dog, reply: {"isDog": false, "size": "unknown"}.
                `,
              },
              { type: "image_url", image_url: { url: `data:image/png;base64,${b64}` } },
            ],
          },
        ],
        temperature: 0,
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    // Extract JSON-like output
    const content = response.data.choices?.[0]?.message?.content?.trim();
    let result = { isDog: false, size: "unknown" };
    console.log("result is ", result);

    try {
      result = JSON.parse(content);
    } catch {
      // fallback: parse manually if AI didn't return pure JSON
      if (content.includes("true")) result.isDog = true;
      if (content.includes("small")) result.size = "small";
      if (content.includes("medium")) result.size = "medium";
      if (content.includes("large")) result.size = "large";
    }

    return result; // { isDog: true, size: "medium" }
  } catch (err) {
    console.error("Dog analysis failed:", err.message);
    return { isDog: false, size: "unknown" };
  }
}

// Configure multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const ext = file.originalname.split(".").pop();
    cb(null, `${Date.now()}-${file.fieldname}.${ext}`);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only PNG, JPEG, or WEBP files are allowed"));
    }
  },
});

// it generate and return the image in same and save data in cache also 
app.post("/dog-with-cloth1", upload.array("images", 2), async (req, res) => {
  try {

    const jobId = req.body.jobId;
    const name = req.body.name;

    if (!jobId || !name) {
      return res.status(400).json({ error: "jobId and name is required" });
    }

    if (!req.files || req.files.length !== 2) {
      return res
        .status(400)
        .json({ error: "Both dog and cloth images are required" });
    }

    // Mark job as pending
    global.jobCache.set(jobId, { status: "pending", name });

    // Read both image files
    const dogBuffer = fs.readFileSync(req.files[0].path);
    const clothBuffer = fs.readFileSync(req.files[1].path);

    // Create a unique hash for these exact images
    const hash = crypto
      .createHash("sha256")
      .update(dogBuffer)
      .update(clothBuffer)
      .digest("hex");

    const cacheKey = `img-${hash}`;

    // ✅ Return cached result if same dog & cloth combination exists
    if (global.jobCache.has(cacheKey)) {
      console.log(`✅ Returning cached result for key: ${cacheKey}`);
      const cached = global.jobCache.get(cacheKey);
      global.jobCache.set(jobId, cached); // Link same result to this jobId
      res.setHeader("Content-Type", "image/png");
      res.setHeader("suggested-cloth-size", cached.DogSize || "Unknown");
      res.setHeader("job-id", jobId);
      res.setHeader("name", cached.name || name);
      return res.send(cached.buffer);
    }

    const { isDog, size: DogSize } = await analyzeDogImage(req.files[0].path);
    console.log("isDog is ", isDog);
    console.log("DogSize is ", DogSize);

    if (!isDog) {
      req.files.forEach((file) => fs.existsSync(file.path) && fs.unlinkSync(file.path));
      return res.status(400).json({ error: "Please upload a valid dog photo as the first image" });
    }

    console.log("AI estimated dog size:", DogSize);


    // ✅ Get actual width and height of the uploaded dog image
    // const { width, height } = await sharp(req.files[0].path).metadata();
    const { width: origWidth, height: origHeight } = await sharp(req.files[0].path).metadata();
    // const size = `${width}x${height}`; // e.g. "768x512"

    // Resize cloth to dog’s image size
    const resizedClothPath = `uploads/resized_${Date.now()}_${req.files[1].path.originalname}`;
    await sharp(req.files[0].path)
      .resize({ origWidth, origHeight, fit: "cover" })
      .toFile(resizedClothPath);

    // Composite (merge) cloth exactly on top of the dog — pixel-accurate
    const mergedPath = `uploads/merged_${Date.now()}.png`;
    await sharp(req.files[0].path)
      .composite([{ input: resizedClothPath, gravity: "center", blend: "over" }])
      .toFile(mergedPath);

    // console.log("✅ Base composite created (no AI, exact pixels).");

    const form = new FormData();
    form.append("model", "gpt-image-1");  //gpt-image-1
    // form.append("prompt", "Make the dog wear this cloth realistically.");
    form.append("prompt", `
Overlay the provided cloth exactly onto the dog, preserving every pixel of the cloth pattern.
Do not modify or add any visual elements such as buttons, seams, shadows, or new textures.
Only adjust the cloth's shape to fit naturally on the dog's body without altering its printed design.`);
    form.append("image[]", fs.createReadStream(mergedPath));
    form.append("size", "1024x1024");
    form.append("quality", "medium"); // explicitly low quality

    // Attach images directly, no toFile()
    for (const file of req.files) {
      form.append("image[]", fs.createReadStream(file.path), file.originalname);
    }

    const response = await axios.post(
      "https://api.openai.com/v1/images/edits",
      form,
      {
        headers: {
          Authorization: `Bearer ${key}`,
          ...form.getHeaders(),
        },
      }
    );

    const base64Image = response.data.data[0].b64_json;
    let buffer = Buffer.from(base64Image, "base64");


    // Resize to original dog image size
    buffer = await sharp(buffer)
      .resize(origWidth, origHeight)  // exact input image size
      .toBuffer();

    // ✅ Cache this result for this cacheKey 
    // global.jobCache.set(cacheKey, { buffer, DogSize });
    // console.log(`🧠 Cached result saved for key: ${cacheKey}`);

    // ✅ Save final result in cache (for both cacheKey & jobId)
    const result = {
      status: "completed",
      name,          // 👈 store name here
      buffer,
      DogSize,
      contentType: "image/png",
      headers: { "Content-Type": "image/png", "suggested-cloth-size": DogSize },
    };

    global.jobCache.set(cacheKey, result);
    global.jobCache.set(jobId, result);

    console.log(`🧠 Job ${jobId} processed and cached (key: ${cacheKey})`);

    res.setHeader("Content-Type", "image/png");
    res.setHeader("suggested-cloth-size", DogSize);
    res.setHeader("Access-Control-Expose-Headers", "suggested-cloth-size");
    res.setHeader("name", name);
    console.log("Sending image with Content-Type:", res.getHeader("Content-Type"));
    console.log("Suggested cloth size header:", res.getHeader("suggested-cloth-size"));
    res.send(buffer);

    // Cleanup
    req.files.forEach((file) => fs.unlinkSync(file.path));
    if (fs.existsSync(resizedClothPath)) fs.unlinkSync(resizedClothPath);
    if (fs.existsSync(mergedPath)) fs.unlinkSync(mergedPath);
  } catch (err) {
    console.error(err.response?.data || err.message);
    global.jobCache.set(req.body.jobId, { status: "failed", error: err.message, name: req.body.name });
    // res.status(500).json({ error: err.message });
    res.status(500).json({ jobId: req.body.jobId, status: "failed", error: err.message });
  }
});

// currently this is running it generate image save in cache and in response just show msg that image generate , generated image fetch from another fetch API
app.post("/dog-with-cloth", upload.array("images", 2), async (req, res) => {
  try {
    const jobId = req.body.jobId;

    const name = req.body.name;

    if (!jobId || !name) {
      return res.status(400).json({ error: "jobId and name is required" });
    }

    if (!req.files || req.files.length !== 2)
      return res.status(400).json({ error: "Both dog and cloth images are required" });


    // Mark job as pending
    global.jobCache.set(jobId, { status: "pending", name });

    // Read both image files
    const dogBuffer = fs.readFileSync(req.files[0].path);
    const clothBuffer = fs.readFileSync(req.files[1].path);

    // Create unique hash (dog+cloth combo)
    const hash = crypto.createHash("sha256").update(dogBuffer).update(clothBuffer).digest("hex");
    const cacheKey = `img-${hash}`;


    // if (global.jobCache.has(cacheKey)) {
    //   console.log(`✅ Returning cached result for key: ${cacheKey}`);
    //   const cached = global.jobCache.get(cacheKey);
    //   global.jobCache.set(jobId, cached); // Link same result to this jobId
    //   res.setHeader("Content-Type", "image/png");
    //   res.setHeader("suggested-cloth-size", cached.DogSize || "Unknown");
    //   res.setHeader("job-id", jobId);
    //   res.setHeader("name", cached.name || name);
    //   return res.send(cached.buffer);
    // }

    if (global.jobCache.has(cacheKey)) {
      const cached = global.jobCache.get(cacheKey);
      global.jobCache.set(jobId, cached);
      return res.json({
        jobId,
        status: "completed",
        message: "Returning cached result.",
      });
    }

    // ----------- AI Processing ------------
    const { isDog, size: DogSize } = await analyzeDogImage(req.files[0].path);
    if (!isDog) {
      req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
      global.jobCache.set(jobId, { status: "failed", error: "Invalid dog image" });
      return res.status(400).json({ jobId, status: "failed", error: "Invalid dog image" });
    }


    // this is crop the dog image when new promp use which is not adding button in image
    // const { width, height } = await sharp(req.files[0].path).metadata();
    // const resizedClothPath = `uploads/resized_${Date.now()}_${req.files[1].originalname}`;
    // await sharp(req.files[0].path).resize({ width, height, fit: "cover" }).toFile(resizedClothPath);

    // const mergedPath = `uploads/merged_${Date.now()}.png`;
    // await sharp(req.files[0].path)
    //   .composite([{ input: resizedClothPath, gravity: "center", blend: "over" }])
    //   .toFile(mergedPath);


    // Resize dog image to 1024x1024 without cropping
    const resizedDogPath = `uploads/dog_resized_${Date.now()}.png`;
    await sharp(req.files[0].path)
      .resize(1024, 1024, {
        fit: "contain",   // keep full dog visible
        background: { r: 0, g: 0, b: 0, alpha: 0 } // transparent background
      })
      .toFile(resizedDogPath);

    // Resize cloth to match resized dog
    const resizedClothPath = `uploads/resized_${Date.now()}_${req.files[1].originalname}`;
    await sharp(req.files[1].path)
      .resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(resizedClothPath);

    // Merge dog + cloth
    const mergedPath = `uploads/merged_${Date.now()}.png`;
    await sharp(resizedDogPath)
      .composite([{ input: resizedClothPath, gravity: "center", blend: "over" }])
      .toFile(mergedPath);


    const form = new FormData();
    form.append("model", "gpt-image-1");
    //     form.append("prompt", `
    // Overlay the provided cloth exactly onto the dog, preserving every pixel of the cloth pattern.
    // Do not modify or add any visual elements.`);
    // form.append("prompt", "Make the dog wear this cloth realistically.");
    // form.append("prompt", "Refine the cloth overlay realistically, do not add buttons or new objects.");  // this is correct prompt this is not adding buttons and anything else
    form.append("prompt", "Refine only the cloth overlay. Keep the dog exactly as is. Do not add, remove, crop, or modify any part of the dog.");
    form.append("image[]", fs.createReadStream(mergedPath));
    form.append("size", "1024x1024");
    form.append("quality", "medium"); // explicitly low quality

    // Attach images directly, no toFile()
    for (const file of req.files) {
      form.append("image[]", fs.createReadStream(file.path), file.originalname);
    }

    const response = await axios.post("https://api.openai.com/v1/images/edits", form, {
      headers: { Authorization: `Bearer ${key}`, ...form.getHeaders() },
    });

    const base64Image = response.data.data[0].b64_json;
    // let buffer = Buffer.from(base64Image, "base64");
    // buffer = await sharp(buffer).resize(width, height).toBuffer();
    const buffer = Buffer.from(base64Image, "base64"); // no need to resize again

    // ✅ Save final response in cache
    // const result = {
    //   status: "completed",
    //   name,          // 👈 store name here
    //   buffer,
    //   DogSize,
    //   contentType: "image/png",
    //   headers: { "Content-Type": "image/png", "suggested-cloth-size": DogSize },
    // };
    const result = {
      status: "completed",
      name,
      buffer,
      DogSize,
      contentType: "image/png",
    };


    global.jobCache.set(cacheKey, result);
    global.jobCache.set(jobId, result);

    console.log(`🧠 Job ${jobId} saved in memory`);

    res.json({ jobId, status: "completed", message: "Image is generated." });

    // Cleanup
    // req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));

    // Cleanup files asynchronously
    // setImmediate(() => {
    //   try {
    //     req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    //     fs.existsSync(resizedDogPath) && fs.unlinkSync(resizedDogPath);
    //     fs.existsSync(resizedClothPath) && fs.unlinkSync(resizedClothPath);
    //     fs.existsSync(mergedPath) && fs.unlinkSync(mergedPath);
    //   } catch (err) {
    //     console.error("Cleanup error:", err.message);
    //   }
    // });

    setImmediate(() => {
      try {
        req.files.forEach(f => fs.existsSync(f.path) && fs.unlinkSync(f.path));
        [resizedDogPath, resizedClothPath, mergedPath].forEach(p => fs.existsSync(p) && fs.unlinkSync(p));
      } catch (err) {
        console.error("Cleanup error:", err.message);
      }
    });

  } catch (err) {
    console.error("❌ Error:", err.message);
    global.jobCache.set(req.body.jobId, { status: "failed", error: err.message });
    res.status(500).json({ jobId: req.body.jobId, status: "failed", error: err.message });
  }
});

// it fetch the generated image which is save in cache
app.get("/job-status/:jobId", (req, res) => {
  const { jobId } = req.params;

  if (!global.jobCache || !global.jobCache.has(jobId)) {
    return res.status(404).json({ error: "Image not found" });
  }

  const jobData = global.jobCache.get(jobId);

  if (jobData.status === "pending") {
    return res.json({ jobId, status: "pending" });
  }

  if (jobData.status === "failed") {
    return res.status(500).json({ jobId, status: "failed", error: jobData.error });
  }

  console.log("job data is ", jobData);

  //   if (jobData.status === "completed") {
  //     res.setHeader("Content-Type", jobData.contentType);
  //     res.setHeader("suggested-cloth-size", jobData.DogSize);
  //     res.setHeader("Access-Control-Expose-Headers", "suggested-cloth-size");
  //     res.setHeader("name", jobData.name);
  //     res.setHeader("Access-Control-Expose-Headers", "suggested-cloth-size");
  //     console.log("Sending image with Content-Type:", res.getHeader("Content-Type"));
  //     console.log("Suggested cloth size header:", res.getHeader("suggested-cloth-size"));
  //     console.log("name:", res.getHeader("name"));
  //     return res.send(jobData.buffer);
  //   }
  // });

  if (jobData.status === "completed") {
    const base64Image = jobData.buffer.toString("base64");

    return res.json({
      jobId,
      status: "completed",
      name: jobData.name,
      suggestedClothSize: jobData.DogSize,
      contentType: jobData.contentType,
      image: `data:${jobData.contentType};base64,${base64Image}`, // 👈 image now inside JSON
    });
  }
});


const start = async () => {
  try {
    // console.log("process.env.MONGO_URI is ",process.env.MONGO_URI);
    // await connectDB(process.env.MONGO_URI)
    server.listen(PORT, HOST, () => {
      console.log(`✅ Server is running on http://${HOST}:${PORT}`);
    });
  }
  catch (error) {
    console.log(error)
  }
}

start()

