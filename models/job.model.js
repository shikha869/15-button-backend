import mongoose from "mongoose";

const jobSchema = new mongoose.Schema({
  jobId: { type: String, required: true, unique: true },
  status: { type: String, enum: ["pending", "done", "failed"], default: "pending" },
  imageUrl: { type: String, default: null },
  error: { type: String, default: null },
}, { timestamps: true });

export default mongoose.model("Job", jobSchema);
