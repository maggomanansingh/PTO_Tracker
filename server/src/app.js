import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import healthRouter from "./routes/health.route.js";
import authRouter from "./routes/auth.route.js";
import leaveRouter from "./routes/leave.route.js";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

// Security middleware
app.use(helmet());

// Request parsing middleware
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Cookie middleware
app.use(cookieParser());
app.use(express.static("public"));

// Application routes
app.use("/healthcheck", healthRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/leaves", leaveRouter);

// Handle unknown API routes
app.use("/api", (req, res) => {
    return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "API endpoint not found",
        data: null
    });
});

// Centralized error handling (must be last)
app.use(errorHandler);

export { app };