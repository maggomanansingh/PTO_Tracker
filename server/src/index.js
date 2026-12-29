import dotenv from "dotenv";
import cron from "node-cron";

import { app } from "./app.js";
import { connectDB } from "./config/database.js";
import { sendDailyHrSummary } from "./services/dailyHrSummary.service.js";

dotenv.config({ path: "server/.env" });

const PORT = process.env.PORT || 3001;

const startServer = async () => {
    try {
        await connectDB();

        // Schedule the daily HR summary at 9:30 AM IST.
        cron.schedule(
            "30 9 * * *",
            async () => {
                try {
                    await sendDailyHrSummary();
                } catch (error) {
                    console.error("Scheduled HR summary failed:", error);
                }
            },
            {
                timezone: "Asia/Kolkata"
            }
        );

        // If the backend starts after 9:30 AM, send today's summary immediately.
        const currentTime = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23"
        }).format(new Date());

        if (currentTime >= "09:30") {
            try {
                await sendDailyHrSummary();
            } catch (error) {
                console.error("Startup HR summary failed:", error);
            }
        }

        const server = app.listen(PORT, () => {
            console.log(`Server http://localhost:${PORT}`);
        });

        server.on("error", (error) => {
            console.error("Server startup error:", error);
            process.exit(1);
        });

    } catch (error) {
        console.error("Application startup failed:", error);
        process.exit(1);
    }
};

startServer();
