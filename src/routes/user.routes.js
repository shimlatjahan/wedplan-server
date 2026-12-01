import express from "express";
import mongoose from "mongoose";
import { verifyToken, verifyRole } from "../middlewares/auth.middlewares.js";

const router = express.Router();

// লগইন করা ইউজারের ফ্রেশ ডেটা (রোল, সাবস্ক্রিপশন ইত্যাদি)
router.get("/me", verifyToken, (req, res) => {
  res.json({
    success: true,
    user: req.user,
  });
});

// প্রোফাইল আপডেট (Role বা Subscription স্ট্যাটাস কখনোই আপডেট করা যাবে না)
router.patch("/me", verifyToken, verifyRole("customer", "vendor", "admin"), async (req, res) => {
  try {
    const { name, image, businessName } = req.body;

    if (!name || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: "Name must be at least 2 characters long",
      });
    }

    const updateFields = {
      name: name.trim(),
      updatedAt: new Date(),
    };

    if (typeof image === "string") {
      updateFields.image = image;
    }

    if (req.user.role === "vendor" && typeof businessName === "string") {
      updateFields.businessName = businessName.trim();
    }

    const usersCollection = mongoose.connection.db.collection("users");
    const filter = mongoose.Types.ObjectId.isValid(req.user.id)
      ? { _id: new mongoose.Types.ObjectId(req.user.id) }
      : { _id: req.user.id };

    await usersCollection.updateOne(filter, { $set: updateFields });
    const updatedUser = await usersCollection.findOne(filter);

    res.json({
      success: true,
      message: "Profile updated successfully",
      user: {
        id: updatedUser._id.toString(),
        email: updatedUser.email,
        name: updatedUser.name,
        image: updatedUser.image || "",
        role: updatedUser.role,
        isBlocked: Boolean(updatedUser.isBlocked),
        businessName: updatedUser.businessName || "",
        subscriptionPlan: updatedUser.subscriptionPlan || "free",
        subscriptionExpiresAt: updatedUser.subscriptionExpiresAt || null,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
      error: error.message,
    });
  }
});

export default router;