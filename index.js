import dotenv from "dotenv";
import app from "./main.js";
import { connectDB } from "./src/db.js";

dotenv.config();

const PORT = process.env.PORT || 5000;

// লোকাল ডেভেলপমেন্টে সার্ভার চালু করার জন্য
if (process.env.NODE_ENV !== "production") {
  connectDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`🚀 Server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
    });
}

export default app;