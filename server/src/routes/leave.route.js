import { Router } from "express";

import {
    createLeave,
    getAllLeaves,
    updateLeaveStatus,
    getMyLeaves
} from "../controllers/leave.controller.js";

import { verifyJWT } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";

const router = Router();

// All leave routes require authentication
router.use(verifyJWT);

// HR routes
router.get("/", authorizeRoles("hr"), getAllLeaves);

router.patch(
    "/:leaveId/status",
    authorizeRoles("hr"),
    updateLeaveStatus
);

// Employee route
router.post("/", createLeave);
router.get("/my-requests", authorizeRoles("employee"), getMyLeaves);


export default router;