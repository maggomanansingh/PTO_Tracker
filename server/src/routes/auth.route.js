import { Router } from "express";

import {
    registerEmployee,
    loginUser
} from "../controllers/auth.controller.js";

const router = Router();

// Public authentication routes
router.route("/register").post(registerEmployee);
router.route("/login").post(loginUser);

export default router;
