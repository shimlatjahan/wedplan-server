import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";

let jwksCache = null;

const getJWKS = () => {
  if (!jwksCache) {
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
    jwksCache = createRemoteJWKSet(new URL(`${clientUrl}/api/auth/jwks`));
  }
  return jwksCache;
};

// ১. JWT ভেরিফিকেশন + MongoDB থেকে ফ্রেশ ইউজার ও Blocked স্ট্যাটাস চেক
export const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Missing authentication token",
      });
    }

    const token = authHeader.split(" ")[1];
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

    const { payload } = await jwtVerify(token, getJWKS(), {
      issuer: clientUrl,
      audience: clientUrl,
    });

    const userId = payload.sub;
    const usersCollection = mongoose.connection.db.collection("users");

    let query = {};
    if (mongoose.Types.ObjectId.isValid(userId)) {
      query = { $or: [{ _id: new mongoose.Types.ObjectId(userId) }, { id: userId }] };
    } else {
      query = { $or: [{ _id: userId }, { id: userId }] };
    }

    const dbUser = await usersCollection.findOne(query);

    if (!dbUser) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not found",
      });
    }

    if (dbUser.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Your account has been blocked by an administrator",
      });
    }

    // সার্ভার থেকেই অথেনটিক ইউজার ডেটা সেট করা হচ্ছে (ক্লায়েন্টের রোল কখনো বিশ্বাস করা হবে না)
    req.user = {
      id: dbUser._id.toString(),
      email: dbUser.email,
      name: dbUser.name,
      image: dbUser.image || "",
      role: dbUser.role || "customer",
      isBlocked: Boolean(dbUser.isBlocked),
      businessName: dbUser.businessName || "",
      subscriptionPlan: dbUser.subscriptionPlan || "free",
      subscriptionExpiresAt: dbUser.subscriptionExpiresAt || null,
    };

    next();
  } catch (error) {
    console.error("JWT Verification Error:", error.message);
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token",
    });
  }
};

// ২. রোল-বেসড অ্যাক্সেস কন্ট্রোল মিডলওয়্যার
export const verifyRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Authentication required",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access restricted to ${allowedRoles.join(", ")}`,
      });
    }

    next();
  };
};