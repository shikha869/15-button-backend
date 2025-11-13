import express from "express";
import multer from "multer";
import fs from "fs";
import dotenv from "dotenv";
import axios from "axios";
import http from "http";
import cors from "cors";

dotenv.config();
const app = express();
const key = process.env.OPENAI_API_KEY;

const PORT = 3001;
const HOST = "0.0.0.0";
const server = http.createServer(app);

app.use(cors({ origin: "*" }));

// Multer setup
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

// ✅ Helper to read image as base64
const toBase64 = (filePath) => fs.readFileSync(filePath, { encoding: "base64" });

// ✅ Route to merge dog and cloth
app.post("/dog-with-cloth", upload.array("images", 2), async (req, res) => {
  try {
    if (!req.files || req.files.length !== 2) {
      return res.status(400).json({ error: "Both dog and cloth images are required" });
    }

    const [dogFile, clothFile] = req.files;
    const dogBase64 = toBase64(dogFile.path);
    const clothBase64 = toBase64(clothFile.path);

    const response = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: "gpt-4o",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Merge the dog and cloth realistically. Keep both images unchanged except for fitting the cloth naturally onto the dog.",
              },
              { type: "image_url", image_url: { url: `data:image/png;base64,${dogBase64}` } },
              { type: "image_url", image_url: { url: `data:image/png;base64,${clothBase64}` } },
            ],
          },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
      }
    );

    // ✅ Handle possible formats
    let imageBase64 = null;

    const content = response.data.choices?.[0]?.message?.content;

    if (Array.isArray(content)) {
      // If content is array (multi-part message)
      const imagePart = content.find((part) => part.type === "image_url");
      if (imagePart?.image_url?.url?.startsWith("data:image")) {
        imageBase64 = imagePart.image_url.url.split(",")[1];
      }
    } else if (typeof content === "string" && content.includes("data:image")) {
      // If message content is just a base64 string
      imageBase64 = content.split(",")[1];
    }

    if (!imageBase64) {
      console.error("No image found in model response:", content);
      return res.status(500).json({ error: "Model did not return an image" });
    }

    const buffer = Buffer.from(imageBase64, "base64");

    // ✅ (Optional) verify output dimensions
    console.log(`Generated image size: ${(buffer.length / 1024).toFixed(2)} KB`);

    res.setHeader("Content-Type", "image/png");
    res.send(buffer);

    // Cleanup
    req.files.forEach((file) => fs.existsSync(file.path) && fs.unlinkSync(file.path));
  } catch (err) {
    console.error("Error:", err.response?.data || err.message);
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
