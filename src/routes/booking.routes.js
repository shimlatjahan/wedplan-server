import { Router } from "express";
import mongoose from "mongoose";
import { Booking } from "../models/Booking.js";
import { Service } from "../models/Service.js";
import { verifyToken, verifyRole } from "../middlewares/auth.middlewares.js";

const router = Router();

// ১. POST /api/bookings — Customer creates a new booking request
router.post(
  "/",
  verifyToken,
  verifyRole("customer"),
  async (req, res) => {
    try {
      const { serviceId, eventDate, guestCount, notes } = req.body;

      if (!serviceId || !mongoose.Types.ObjectId.isValid(serviceId)) {
        return res.status(400).json({
          success: false,
          message: "Valid service ID is required",
        });
      }

      if (!eventDate) {
        return res.status(400).json({
          success: false,
          message: "Event date is required",
        });
      }

      const service = await Service.findById(serviceId);
      if (!service || !service.isActive) {
        return res.status(404).json({
          success: false,
          message: "Service not found or currently unavailable",
        });
      }

      const parsedDate = new Date(eventDate);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid event date format",
        });
      }

      const newBooking = await Booking.create({
        service: service._id,
        serviceTitle: service.title,
        serviceCategory: service.category,
        serviceImage: service.images?.[0] || "",
        customer: req.user.id,
        customerName: req.user.name,
        customerEmail: req.user.email,
        vendor: service.vendor,
        vendorName: service.vendorName || "Verified Vendor",
        eventDate: parsedDate,
        guestCount: Number(guestCount) || 100,
        notes: typeof notes === "string" ? notes.trim() : "",
        totalAmount: service.price,
        status: "pending",
        paymentStatus: "unpaid",
      });

      res.status(201).json({
        success: true,
        message: "Booking request submitted successfully",
        booking: newBooking,
      });
    } catch (error) {
      console.error("Error creating booking:", error);
      res.status(500).json({
        success: false,
        message: "Failed to submit booking request",
      });
    }
  }
);

// ২. GET /api/bookings/my-bookings — Customer's own bookings
router.get(
  "/my-bookings",
  verifyToken,
  verifyRole("customer"),
  async (req, res) => {
    try {
      const bookings = await Booking.find({ customer: req.user.id })
        .populate("service", "title category location images price pricingUnit")
        .populate("vendor", "name businessName email")
        .sort({ createdAt: -1 });

      res.json({ success: true, bookings });
    } catch (error) {
      console.error("Error fetching customer bookings:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch your bookings",
      });
    }
  }
);

// ৩. GET /api/bookings/vendor-bookings — Vendor's incoming booking requests
router.get(
  "/vendor-bookings",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const bookings = await Booking.find({ vendor: req.user.id })
        .populate("service", "title category location images price pricingUnit")
        .populate("customer", "name email image")
        .sort({ createdAt: -1 });

      res.json({ success: true, bookings });
    } catch (error) {
      console.error("Error fetching vendor bookings:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch booking requests",
      });
    }
  }
);

// ৪. GET /api/bookings — Admin view all bookings
router.get(
  "/",
  verifyToken,
  verifyRole("admin"),
  async (req, res) => {
    try {
      const bookings = await Booking.find({})
        .populate("service", "title category location")
        .populate("customer", "name email")
        .populate("vendor", "name businessName email")
        .sort({ createdAt: -1 });

      res.json({ success: true, bookings });
    } catch (error) {
      console.error("Error fetching all bookings:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch bookings",
      });
    }
  }
);

// ৫. PATCH /api/bookings/:id/status — Vendor Accept/Reject/Complete or Customer Cancel
router.patch(
  "/:id/status",
  verifyToken,
  verifyRole("vendor", "customer", "admin"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, message: "Invalid booking ID" });
      }

      const booking = await Booking.findById(id);
      if (!booking) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }

      const user = req.user;

      if (user.role === "vendor") {
        if (booking.vendor.toString() !== user.id) {
          return res.status(403).json({
            success: false,
            message: "Forbidden: You can only manage your own booking requests",
          });
        }
        if (!["accepted", "rejected", "completed"].includes(status)) {
          return res.status(400).json({
            success: false,
            message: "Vendors can only set status to accepted, rejected, or completed",
          });
        }
      } else if (user.role === "customer") {
        if (booking.customer.toString() !== user.id) {
          return res.status(403).json({
            success: false,
            message: "Forbidden: You can only cancel your own bookings",
          });
        }
        if (status !== "cancelled" || booking.status !== "pending") {
          return res.status(400).json({
            success: false,
            message: "Only pending bookings can be cancelled",
          });
        }
      }

      booking.status = status;
      await booking.save();

      res.json({
        success: true,
        message: `Booking marked as ${status}`,
        booking,
      });
    } catch (error) {
      console.error("Error updating booking status:", error);
      res.status(500).json({
        success: false,
        message: "Failed to update booking status",
      });
    }
  }
);

export default router;