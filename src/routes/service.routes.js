import { Router } from "express";
import mongoose from "mongoose";
import { Service } from "../models/Service.js";
import { verifyToken, verifyRole } from "../middlewares/auth.middlewares.js";

// Populate-এর জন্য User মডেল রেজিস্টার নিশ্চিত করা
if (!mongoose.models.User) {
  mongoose.model(
    "User",
    new mongoose.Schema({}, { strict: false, collection: "users" })
  );
}

const router = Router();

// ১. GET /api/services — Public Browse (Search, Category, Location, Price Range, Sort, Pagination)
router.get("/", async (req, res) => {
  try {
    const {
      search = "",
      category = "",
      location = "",
      minPrice,
      maxPrice,
      sort = "newest",
      featured,
      page = "1",
      limit = "9",
    } = req.query;

    const query = { isActive: true };

    if (typeof search === "string" && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [
        { title: regex },
        { description: regex },
        { location: regex },
        { vendorName: regex },
        { category: regex },
      ];
    }

    if (typeof category === "string" && category.trim() && category !== "all") {
      query.category = category.trim();
    }

    if (typeof location === "string" && location.trim()) {
      query.location = new RegExp(location.trim(), "i");
    }

    if (minPrice || maxPrice) {
      const priceFilter = {};
      if (minPrice && !isNaN(Number(minPrice))) priceFilter.$gte = Number(minPrice);
      if (maxPrice && !isNaN(Number(maxPrice))) priceFilter.$lte = Number(maxPrice);
      if (Object.keys(priceFilter).length > 0) {
        query.price = priceFilter;
      }
    }

    if (featured === "true") {
      query.isFeatured = true;
    }

    let sortOption = { createdAt: -1 };
    if (sort === "price_asc") sortOption = { price: 1 };
    else if (sort === "price_desc") sortOption = { price: -1 };
    else if (sort === "rating") sortOption = { rating: -1, reviewCount: -1 };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 9);
    const skip = (pageNum - 1) * limitNum;

    const [services, total] = await Promise.all([
      Service.find(query)
        .populate("vendor", "name businessName image email subscriptionPlan")
        .sort(sortOption)
        .skip(skip)
        .limit(limitNum),
      Service.countDocuments(query),
    ]);

    res.json({
      success: true,
      services,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error("Error fetching services:", error);
    res.status(500).json({ success: false, message: "Failed to fetch services" });
  }
});

// ২. GET /api/services/my-services — Vendor's Own Services & Plan Limit Info
router.get(
  "/my-services",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const user = req.user;
      const services = await Service.find({ vendor: user.id }).sort({ createdAt: -1 });

      const isPro = user.subscriptionPlan === "pro";
      const maxFreeLimit = 3;

      res.json({
        success: true,
        services,
        usage: {
          count: services.length,
          limit: isPro ? null : maxFreeLimit,
          isPro,
          canCreateMore: isPro || services.length < maxFreeLimit,
        },
      });
    } catch (error) {
      console.error("Error fetching vendor services:", error);
      res.status(500).json({ success: false, message: "Failed to fetch your services" });
    }
  }
);

// ৩. GET /api/services/:id — Single Service Details
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid service ID" });
    }

    const service = await Service.findById(id).populate(
      "vendor",
      "name businessName image email subscriptionPlan"
    );

    if (!service) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    res.json({ success: true, service });
  } catch (error) {
    console.error("Error fetching single service:", error);
    res.status(500).json({ success: false, message: "Failed to fetch service details" });
  }
});

// ৪. POST /api/services — Create Service (Vendor Only + Free 3-Service Limit)
router.post(
  "/",
  verifyToken,
  verifyRole("vendor"),
  async (req, res) => {
    try {
      const user = req.user;
      const isPro = user.subscriptionPlan === "pro";

      // Free Vendor সর্বোচ্চ ৩টি সার্ভিস তৈরি করতে পারবে
      if (!isPro) {
        const existingCount = await Service.countDocuments({ vendor: user.id });
        if (existingCount >= 3) {
          return res.status(403).json({
            success: false,
            code: "SERVICE_LIMIT_REACHED",
            message:
              "Free vendors can list up to 3 services. Upgrade to Pro for unlimited listings!",
          });
        }
      }

      const { title, description, category, price, pricingUnit, location, images, features } =
        req.body;

      if (!title || !description || !category || price === undefined || !location) {
        return res.status(400).json({
          success: false,
          message: "Title, description, category, price, and location are required",
        });
      }

      const newService = await Service.create({
        title: title.trim(),
        description: description.trim(),
        category,
        price: Number(price),
        pricingUnit: pricingUnit || "per event",
        location: location.trim(),
        images: Array.isArray(images) ? images : [],
        features: Array.isArray(features) ? features : [],
        vendor: user.id,
        vendorName: user.businessName || user.name,
        vendorEmail: user.email,
      });

      res.status(201).json({
        success: true,
        message: "Service created successfully",
        service: newService,
      });
    } catch (error) {
      console.error("Error creating service:", error);
      res.status(400).json({
        success: false,
        message: error?.message || "Failed to create service",
      });
    }
  }
);

// ৫. PATCH /api/services/:id — Update Service (Owner Vendor or Admin)
router.patch(
  "/:id",
  verifyToken,
  verifyRole("vendor", "admin"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, message: "Invalid service ID" });
      }

      const service = await Service.findById(id);
      if (!service) {
        return res.status(404).json({ success: false, message: "Service not found" });
      }

      const user = req.user;

      if (user.role === "vendor" && service.vendor.toString() !== user.id) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You can only update your own services",
        });
      }

      const allowedUpdates = [
        "title",
        "description",
        "category",
        "price",
        "pricingUnit",
        "location",
        "images",
        "features",
        "isActive",
      ];

      if (user.role === "admin" && typeof req.body.isFeatured === "boolean") {
        service.isFeatured = req.body.isFeatured;
      }

      for (const field of allowedUpdates) {
        if (req.body[field] !== undefined) {
          service[field] =
            field === "price" ? Number(req.body[field]) : req.body[field];
        }
      }

      await service.save();

      res.json({
        success: true,
        message: "Service updated successfully",
        service,
      });
    } catch (error) {
      console.error("Error updating service:", error);
      res.status(400).json({
        success: false,
        message: error?.message || "Failed to update service",
      });
    }
  }
);

// ৬. DELETE /api/services/:id — Delete Service (Owner Vendor or Admin)
router.delete(
  "/:id",
  verifyToken,
  verifyRole("vendor", "admin"),
  async (req, res) => {
    try {
      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, message: "Invalid service ID" });
      }

      const service = await Service.findById(id);
      if (!service) {
        return res.status(404).json({ success: false, message: "Service not found" });
      }

      const user = req.user;

      if (user.role === "vendor" && service.vendor.toString() !== user.id) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You can only delete your own services",
        });
      }

      await service.deleteOne();

      res.json({
        success: true,
        message: "Service deleted successfully",
      });
    } catch (error) {
      console.error("Error deleting service:", error);
      res.status(500).json({ success: false, message: "Failed to delete service" });
    }
  }
);

export default router;