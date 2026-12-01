import { Router } from "express";
import mongoose from "mongoose";
import Stripe from "stripe";
import { Payment } from "../models/Payment.js";
import { Booking } from "../models/Booking.js";
import { verifyToken, verifyRole } from "../middlewares/auth.middlewares.js";

const router = Router();

const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not configured in server .env");
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY);
};

// ১. POST /api/payments/create-booking-session — Customer Booking Payment
router.post(
  "/create-booking-session",
  verifyToken,
  verifyRole("customer"),
  async (req, res) => {
    try {
      const { bookingId } = req.body;
      if (!bookingId || !mongoose.Types.ObjectId.isValid(bookingId)) {
        return res.status(400).json({ success: false, message: "Valid booking ID is required" });
      }

      const booking = await Booking.findById(bookingId);
      if (!booking) {
        return res.status(404).json({ success: false, message: "Booking not found" });
      }

      if (booking.customer.toString() !== req.user.id) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You can only pay for your own bookings",
        });
      }

      if (booking.status !== "accepted") {
        return res.status(400).json({
          success: false,
          message: "Booking must be accepted by the vendor before payment",
        });
      }

      if (booking.paymentStatus === "paid") {
        return res.status(400).json({
          success: false,
          message: "This booking is already paid",
        });
      }

      const stripe = getStripe();
      const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: req.user.email,
        line_items: [
          {
            price_data: {
              currency: "bdt",
              product_data: {
                name: booking.serviceTitle,
                description: `Wedding Service Booking (${booking.vendorName}) - Event Date: ${new Date(
                  booking.eventDate
                ).toLocaleDateString("en-GB")}`,
              },
              unit_amount: Math.round(booking.totalAmount * 100),
            },
            quantity: 1,
          },
        ],
        metadata: {
          paymentType: "booking",
          bookingId: booking._id.toString(),
          userId: req.user.id,
          userEmail: req.user.email,
        },
        success_url: `${clientUrl}/dashboard/customer/payments?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientUrl}/dashboard/customer/payments?bookingId=${booking._id.toString()}&canceled=true`,
      });

      res.json({ success: true, url: session.url, sessionId: session.id });
    } catch (error) {
      console.error("Stripe Booking Session Error:", error);
      res.status(500).json({
        success: false,
        message: error?.message || "Failed to initialize payment session",
      });
    }
  }
);

// ২. POST /api/payments/create-subscription-session — Vendor Pro Subscription Upgrade
router.post(
  "/create-subscription-session",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      if (req.user.subscriptionPlan === "pro") {
        return res.status(400).json({
          success: false,
          message: "You are already subscribed to the Pro plan!",
        });
      }

      const stripe = getStripe();
      const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
      const proPriceBdt = 1500;

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: req.user.email,
        line_items: [
          {
            price_data: {
              currency: "bdt",
              product_data: {
                name: "WedPlan Vendor Pro Plan (30 Days)",
                description:
                  "Unlock unlimited wedding service listings, PRO badge, and priority visibility.",
              },
              unit_amount: proPriceBdt * 100,
            },
            quantity: 1,
          },
        ],
        metadata: {
          paymentType: "subscription",
          userId: req.user.id,
          userEmail: req.user.email,
        },
        success_url: `${clientUrl}/dashboard/vendor/subscription?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientUrl}/dashboard/vendor/subscription?canceled=true`,
      });

      res.json({ success: true, url: session.url, sessionId: session.id });
    } catch (error) {
      console.error("Stripe Subscription Session Error:", error);
      res.status(500).json({
        success: false,
        message: error?.message || "Failed to initialize Pro subscription checkout",
      });
    }
  }
);

// ৩. POST /api/payments/verify-session — Verify Stripe Checkout & Update DB
router.post("/verify-session", verifyToken, async (req, res) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId || typeof sessionId !== "string") {
      return res.status(400).json({ success: false, message: "Session ID is required" });
    }

    // আগে থেকেই ভেরিফাই করা থাকলে ডুপ্লিকেট এন্ট্রি আটকাবে
    const existingPayment = await Payment.findOne({ stripeSessionId: sessionId });
    if (existingPayment) {
      return res.json({
        success: true,
        alreadyVerified: true,
        payment: existingPayment,
        message: "Payment already verified",
      });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid") {
      return res.status(400).json({
        success: false,
        message: "Payment has not been completed yet",
      });
    }

    const paymentType = session.metadata?.paymentType;
    const userId = session.metadata?.userId || req.user.id;
    const amount = (session.amount_total || 0) / 100;
    const paymentIntentId =
      typeof session.payment_intent === "string" ? session.payment_intent : session.id;

    if (paymentType === "booking") {
      const bookingId = session.metadata?.bookingId;
      const booking = await Booking.findById(bookingId);

      if (!booking) {
        return res.status(404).json({ success: false, message: "Associated booking not found" });
      }

      booking.paymentStatus = "paid";
      booking.paidAt = new Date();
      booking.paymentIntentId = paymentIntentId;
      await booking.save();

      const paymentRecord = await Payment.create({
        user: userId,
        userEmail: req.user.email,
        paymentType: "booking",
        booking: booking._id,
        description: `Booking Payment: ${booking.serviceTitle}`,
        amount,
        currency: (session.currency || "bdt").toUpperCase(),
        stripeSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
        status: "paid",
      });

      return res.json({
        success: true,
        message: "Booking payment verified successfully!",
        payment: paymentRecord,
      });
    }

    if (paymentType === "subscription") {
      const usersCollection = mongoose.connection.db.collection("users");
      const userQuery = mongoose.Types.ObjectId.isValid(userId)
        ? { $or: [{ _id: new mongoose.Types.ObjectId(userId) }, { id: userId }] }
        : { $or: [{ _id: userId }, { id: userId }] };

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 30);

      await usersCollection.updateOne(userQuery, {
        $set: {
          subscriptionPlan: "pro",
          subscriptionExpiresAt: expiresAt,
        },
      });

      const paymentRecord = await Payment.create({
        user: userId,
        userEmail: req.user.email,
        paymentType: "subscription",
        description: "WedPlan Vendor Pro Plan (30 Days)",
        amount,
        currency: (session.currency || "bdt").toUpperCase(),
        stripeSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
        status: "paid",
      });

      return res.json({
        success: true,
        message: "Upgraded to Vendor Pro Plan successfully!",
        payment: paymentRecord,
      });
    }

    return res.status(400).json({ success: false, message: "Unknown payment metadata type" });
  } catch (error) {
    console.error("Verify Session Error:", error);
    res.status(500).json({
      success: false,
      message: error?.message || "Failed to verify Stripe payment",
    });
  }
});

// ৪. GET /api/payments/my-payments — Logged-in User's Payment History
router.get("/my-payments", verifyToken, async (req, res) => {
  try {
    const payments = await Payment.find({ user: req.user.id }).sort({ createdAt: -1 });
    res.json({ success: true, payments });
  } catch (error) {
    console.error("Error fetching payments:", error);
    res.status(500).json({ success: false, message: "Failed to fetch payment history" });
  }
});

export default router;