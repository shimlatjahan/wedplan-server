import mongoose from "mongoose";

let isConnected = false;

export const connectDB = async () => {
  if (isConnected) return;

  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      dbName: process.env.DB_NAME || "wedplan",
    });
    isConnected = true;
    console.log(`✅ MongoDB Connected to DB: ${process.env.DB_NAME || "wedplan"}`);
  } catch (error) {
    console.error("❌ MongoDB Connection Error:", error.message);
    throw error;
  }
};