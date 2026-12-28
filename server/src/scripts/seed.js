import dotenv from "dotenv";
import bcrypt from "bcryptjs";

dotenv.config({ path: "server/.env" });

// Load database only after environment variables are loaded
const { pool } = await import("../config/database.js");

const seedUsers = async () => {
    const users = [
        {
            name: "Aarav Sharma",
            email: "aarav@ptotracker.demo",
            role: "employee"
        },
        {
            name: "Priya Verma",
            email: "priya@ptotracker.demo",
            role: "employee"
        },
        {
            name: "Rahul Gupta",
            email: "rahul@ptotracker.demo",
            role: "employee"
        },
        {
            name: "Ananya Singh",
            email: "ananya@ptotracker.demo",
            role: "employee"
        },
        {
            name: "Rohan Mehta",
            email: "rohan@ptotracker.demo",
            role: "employee"
        },
        {
            name: "HR Administrator",
            email: "mananmaggo@gmail.com",
            role: "hr"
        }
    ];

    const passwordHash = await bcrypt.hash("Demo@12345", 12);

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        for (const user of users) {
            await client.query(
                `INSERT INTO users (name, email, password_hash, role)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (email) DO NOTHING`,
                [
                    user.name,
                    user.email,
                    passwordHash,
                    user.role
                ]
            );
        }

        await client.query("COMMIT");

        console.log("Database seeded successfully");
        console.log("5 employees and 1 HR account processed");

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Database seeding failed:", error);
        process.exitCode = 1;

    } finally {
        client.release();
        await pool.end();
    }
};

seedUsers();
