import jwt from "jsonwebtoken";

import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const verifyJWT = asyncHandler(async (req, res, next) => {
    // 1. Extract token from cookie or Authorization header
    const token =
        req.cookies?.accessToken ||
        req.headers.authorization?.replace(/^Bearer\s+/i, "");

    if (!token) {
        throw new ApiError(401, "Unauthorized request. Access token missing");
    }

    // 2. Verify JWT
    let decodedToken;

    try {
        decodedToken = jwt.verify(
            token,
            process.env.ACCESS_TOKEN_SECRET
        );
    } catch (error) {
        throw new ApiError(401, "Invalid or expired access token");
    }

    // 3. Validate decoded user information
    const userId = decodedToken.id || decodedToken.userId || decodedToken.sub;

    if (!userId) {
        throw new ApiError(401, "Invalid access token payload");
    }

    // 4. Attach authenticated user to request
    req.user = {
        id: Number(userId),
        role: decodedToken.role
    };

    if (!Number.isInteger(req.user.id) || req.user.id <= 0) {
        throw new ApiError(401, "Invalid user information in access token");
    }

    next();
});

export { verifyJWT };