import { Router } from "express";

import {
    registerEmployee,
    loginUser,
    refreshAccessToken,
    logoutUser
} from "../controllers/auth.controller.js";

import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.route("/register").post(registerEmployee);
router.route("/login").post(loginUser);

router.route("/refresh-token").post(refreshAccessToken);
router.route("/logout").post(verifyJWT, logoutUser);

export default router;
