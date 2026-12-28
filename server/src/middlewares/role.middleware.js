import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const authorizeRoles = (...allowedRoles) => {
    return asyncHandler(async (req, res, next) => {
        // Ensure the user is authenticated
        if (!req.user) {
            throw new ApiError(401, "Unauthorized request");
        }

        // Check whether the user's role is permitted
        if (!allowedRoles.includes(req.user.role)) {
            throw new ApiError(
                403,
                "You are not authorized to perform this action"
            );
        }

        next();
    });
};

export { authorizeRoles };
