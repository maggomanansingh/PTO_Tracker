import { Router } from "express";

import { createLeave } from "../controllers/leave.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

// All leave routes require authentication
router.use(verifyJWT);

// Submit a leave request
router.route("/").post(createLeave);

export default router;