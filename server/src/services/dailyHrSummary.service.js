import { pool } from "../config/database.js";
import { sendEmail } from "./mail.service.js";

const sendDailyHrSummary = async () => {
    const client = await pool.connect();

    let lockAcquired = false;
    let lockDateNumber = null;

    try {
        // Get today's date according to Indian Standard Time.
        const dateResult = await client.query(`
            SELECT
                (NOW() AT TIME ZONE 'Asia/Kolkata')::date AS today,
                (
                    (NOW() AT TIME ZONE 'Asia/Kolkata')::date
                    - DATE '2000-01-01'
                )::int AS date_number
        `);

        const today = dateResult.rows[0].today;
        lockDateNumber = dateResult.rows[0].date_number;

        // Prevent multiple instances from sending the same day's email.
        await client.query(
            "SELECT pg_advisory_lock($1, $2)",
            [741852, lockDateNumber]
        );

        lockAcquired = true;

        // Check whether today's email has already been sent.
        const logResult = await client.query(
            `SELECT 1
             FROM daily_hr_email_logs
             WHERE summary_date = $1`,
            [today]
        );

        if (logResult.rowCount > 0) {
            console.log("Daily HR summary already sent for:", today);
            return;
        }

        // Find employees whose approved leave covers today.
        const employeesResult = await client.query(
            `SELECT DISTINCT u.name, u.email
             FROM leave_requests lr
             JOIN users u ON u.id = lr.user_id
             WHERE lr.status = 'approved'
               AND lr.from_date <= $1
               AND lr.to_date >= $1
             ORDER BY u.name`,
            [today]
        );

        // Do not send an email when nobody is on leave.
        if (employeesResult.rowCount === 0) {
            console.log("No employees are on approved leave today:", today);
            return;
        }

        // Find HR email recipients.
        const hrResult = await client.query(
            `SELECT email
             FROM users
             WHERE role = 'hr'
               AND email IS NOT NULL`
        );

        if (hrResult.rowCount === 0) {
            console.log("No HR email recipients found.");
            return;
        }

        const employees = employeesResult.rows;

        const employeeList = employees
            .map((employee, index) =>
                `${index + 1}. ${employee.name}`
            )
            .join("\n");

        const employeeHtml = employees
            .map((employee, index) => {
                const safeName = employee.name
                    .replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#039;");

                return `<li>${safeName}</li>`;
            })
            .join("");

        const formattedDate = new Date(today).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            timeZone: "UTC"
        });

        const recipients = hrResult.rows.map((hr) => hr.email);

        await sendEmail({
            to: recipients,
            subject: `Employees on Leave - ${formattedDate}`,
            text:
                `Today, ${formattedDate}, the following employees are on approved leave:\n\n` +
                employeeList,
            html: `
                <h2>Daily Leave Summary</h2>
                <p>
                    Today, <strong>${formattedDate}</strong>,
                    the following employees are on approved leave:
                </p>
                <ol>
                    ${employeeHtml}
                </ol>
            `
        });

        // Record the date only after the email is successfully sent.
        await client.query(
            `INSERT INTO daily_hr_email_logs (summary_date)
             VALUES ($1)
             ON CONFLICT (summary_date) DO NOTHING`,
            [today]
        );

        console.log("Daily HR summary sent successfully for:", today);

    } catch (error) {
        console.error("Daily HR summary failed:", error);
        throw error;

    } finally {
        if (lockAcquired) {
            try {
                await client.query(
                    "SELECT pg_advisory_unlock($1, $2)",
                    [741852, lockDateNumber]
                );
            } catch (error) {
                console.error("Failed to release daily HR email lock:", error);
            }
        }

        client.release();
    }
};

export { sendDailyHrSummary };
