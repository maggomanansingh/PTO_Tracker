import dotenv from "dotenv";
import { app } from "./app.js";
import { connectDB } from "./config/database.js";

dotenv.config({ path: "server/.env" });

const PORT = process.env.PORT || 3001;

const startServer = async () => {
    try {
        await connectDB();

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