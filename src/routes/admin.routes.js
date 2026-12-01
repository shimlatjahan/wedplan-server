import { Router } from "express";
import mongoose from "mongoose";
import { Service } from "../models/Service.js";
import { Booking } from "../models/Booking.js";
import { Payment } from "../models/Payment.js";
import { verifyToken, verifyRole } from "../middlewares/auth.middlewares.js";

const router = Router();

// সব অ্যাডমিন রাউটের জন্য টোকেন ও admin রোল বাধ্যতামূলক
router.use(verifyToken, verifyRole("admin"));

// ১. GET /api/admin/stats — প্ল্যাটফর্মের সামগ্রিক পরিসংখ্যান
router.get("/stats", async (req, res) => {
  try {
    const usersCollection = mongoose.connection.db.collection("users");

    const [
      totalUsers,
      totalVendors,
      totalCustomers,
      totalServices,
      totalBookings,
      paidPayments,
    ] = await Promise.all([
      usersCollection.countDocuments({}),
      usersCollection.countDocuments({ role: "vendor" }),
      usersCollection.countDocuments({ role: "customer" }),
      Service.countDocuments({}),
      Booking.countDocuments({}),
      Payment.find({ status: "paid" }).select("amount"),
    ]);

    const totalRevenue = paidPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalVendors,
        totalCustomers,
        totalServices,
        totalBookings,
        totalRevenue,
      },
    });
  } catch (error) {
    console.error("Admin Stats Error:", error);
    res.status(500).json({ success: false, message: "Failed to load platform stats" });
  }
});

// ২. GET /api/admin/users — সব ইউজারের তালিকা
router.get("/users", async (req, res) => {
  try {
    const usersCollection = mongoose.connection.db.collection("users");
    const users = await usersCollection
      .find({}, { projection: { password: 0 } })
      .sort({ createdAt: -1 })
      .toArray();

    const formattedUsers = users.map((u) => ({
      ...u,
      _id: u._id.toString(),
    }));

    res.json({ success: true, users: formattedUsers });
  } catch (error) {
    console.error("Admin Get Users Error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch users" });
  }
});

// ৩. PATCH /api/admin/users/:id/role — ইউজারের রোল পরিবর্তন
router.patch("/users/:id/role", async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    if (!["customer", "vendor", "admin"].includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid role specified" });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot change your own admin role",
      });
    }

    const usersCollection = mongoose.connection.db.collection("users");
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { $or: [{ _id: new mongoose.Types.ObjectId(id) }, { id }] }
      : { $or: [{ _id: id }, { id }] };

    const result = await usersCollection.updateOne(query, { $set: { role } });

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.json({ success: true, message: `User role updated to ${role}` });
  } catch (error) {
    console.error("Admin Update Role Error:", error);
    res.status(500).json({ success: false, message: "Failed to update user role" });
  }
});

// ৪. PATCH /api/admin/users/:id/block — ইউজার Block বা Unblock করা
router.patch("/users/:id/block", async (req, res) => {
  try {
    const { id } = req.params;
    const { isBlocked } = req.body;

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot block your own account",
      });
    }

    const usersCollection = mongoose.connection.db.collection("users");
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { $or: [{ _id: new mongoose.Types.ObjectId(id) }, { id }] }
      : { $or: [{ _id: id }, { id }] };

    const result = await usersCollection.updateOne(query, {
      $set: { isBlocked: Boolean(isBlocked) },
    });

    if (result.matchedCount === 0) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    res.json({
      success: true,
      message: isBlocked ? "User has been blocked" : "User has been unblocked",
    });
  } catch (error) {
    console.error("Admin Block User Error:", error);
    res.status(500).json({ success: false, message: "Failed to update block status" });
  }
});

// ৫. GET /api/admin/services — সব ভেন্ডরের সার্ভিস তালিকা
router.get("/services", async (req, res) => {
  try {
    const services = await Service.find({}).sort({ createdAt: -1 });
    res.json({ success: true, services });
  } catch (error) {
    console.error("Admin Get Services Error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch services" });
  }
});

// ৬. DELETE /api/admin/services/:id — অ্যাডমিন কর্তৃক যেকোনো সার্ভিস ডিলিট
router.delete("/services/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid service ID" });
    }

    const deleted = await Service.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    res.json({ success: true, message: "Service removed by admin" });
  } catch (error) {
    console.error("Admin Delete Service Error:", error);
    res.status(500).json({ success: false, message: "Failed to delete service" });
  }
});

// ৭. GET /api/admin/bookings — প্ল্যাটফর্মের সব বুকিং তালিকা
router.get("/bookings", async (req, res) => {
  try {
    const bookings = await Booking.find({}).sort({ createdAt: -1 });
    res.json({ success: true, bookings });
  } catch (error) {
    console.error("Admin Get Bookings Error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch bookings" });
  }
});

export default router;