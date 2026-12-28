import { Router } from "express";

import {
    createLeave,
    getAllLeaves
} from "../controllers/leave.controller.js";

import { verifyJWT } from "../middlewares/auth.middleware.js";
import { authorizeRoles } from "../middlewares/role.middleware.js";

const router = Router();

// All leave routes require authentication
router.use(verifyJWT);

// HR can view all leave requests
router.get("/", authorizeRoles("hr"), getAllLeaves);

// Employees can submit leave requests
router.post("/", createLeave);

export default router;