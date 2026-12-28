import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import healthRouter from "./routes/health.route.js";
import authRouter from "./routes/auth.route.js";
import leaveRouter from "./routes/leave.route.js";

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

export { app };