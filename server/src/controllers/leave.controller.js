import { pool } from "../config/database.js";
import { sendEmail } from "../services/mail.service.js";

import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";


// Validate YYYY-MM-DD date format
const isValidDate = (date) => {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const [year, month, day] = date.split("-").map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));

    return (
        parsedDate.getUTCFullYear() === year &&
        parsedDate.getUTCMonth() === month - 1 &&
        parsedDate.getUTCDate() === day
    );
};


// Employee: Submit leave request
const createLeave = asyncHandler(async (req, res) => {
    const { leaveTypeId, fromDate, toDate, reason } = req.body;

    const userId = req.user.id;
    const numericLeaveTypeId = Number(leaveTypeId);

    if (!Number.isInteger(numericLeaveTypeId) || numericLeaveTypeId <= 0) {
        throw new ApiError(400, "Invalid leave type");
    }

    if (!isValidDate(fromDate) || !isValidDate(toDate)) {
        throw new ApiError(400, "Invalid date format. Use YYYY-MM-DD");
    }

    if (fromDate > toDate) {
        throw new ApiError(400, "End date cannot be before start date");
    }

    if (reason !== undefined && typeof reason !== "string") {
        throw new ApiError(400, "Invalid leave reason");
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Lock employee row
        const userResult = await client.query(
            `SELECT id, role
             FROM users
             WHERE id = $1
             FOR UPDATE`,
            [userId]
        );

        if (userResult.rowCount === 0) {
            throw new ApiError(404, "Employee not found");
        }

        if (userResult.rows[0].role !== "employee") {
            throw new ApiError(403, "Only employees can request leave");
        }

        // 2. Reject past dates
        const dateResult = await client.query(
            "SELECT CURRENT_DATE::text AS today"
        );

        if (fromDate < dateResult.rows[0].today) {
            throw new ApiError(400, "Leave cannot be requested for past dates");
        }

        // 3. Check leave type
        const leaveTypeResult = await client.query(
            `SELECT id, name, annual_quota
             FROM leave_types
             WHERE id = $1`,
            [numericLeaveTypeId]
        );

        if (leaveTypeResult.rowCount === 0) {
            throw new ApiError(404, "Leave type not found");
        }

        const annualQuota = leaveTypeResult.rows[0].annual_quota;

        // 4. Calculate working days
        const daysResult = await client.query(
            `SELECT COUNT(*)::int AS total_days
             FROM generate_series(
                 $1::date,
                 $2::date,
                 INTERVAL '1 day'
             ) AS dates(day)
             WHERE EXTRACT(DOW FROM dates.day) NOT IN (0, 6)
               AND NOT EXISTS (
                   SELECT 1
                   FROM holidays
                   WHERE holidays.day = dates.day::date
               )`,
            [fromDate, toDate]
        );

        const leaveDays = daysResult.rows[0].total_days;

        if (leaveDays === 0) {
            throw new ApiError(400, "Selected dates contain no working days");
        }

        // 5. Check overlapping requests
        const overlapResult = await client.query(
            `SELECT EXISTS (
                SELECT 1
                FROM leave_requests
                WHERE user_id = $1
                  AND status IN ('pending', 'approved')
                  AND from_date <= $3
                  AND to_date >= $2
            ) AS has_overlap`,
            [userId, fromDate, toDate]
        );

        if (overlapResult.rows[0].has_overlap) {
            throw new ApiError(
                409,
                "You already have a pending or approved leave request for these dates"
            );
        }

        // 6. Check leave balance
        const balanceResult = await client.query(
            `SELECT COALESCE(SUM(days), 0)::int AS used_days
             FROM leave_requests
             WHERE user_id = $1
               AND leave_type_id = $2
               AND status IN ('pending', 'approved')`,
            [userId, numericLeaveTypeId]
        );

        const usedDays = balanceResult.rows[0].used_days;
        const remainingDays = annualQuota - usedDays;

        if (leaveDays > remainingDays) {
            throw new ApiError(
                400,
                `Insufficient leave balance. Available days: ${remainingDays}`
            );
        }

        // 7. Insert leave request
        const requestResult = await client.query(
            `INSERT INTO leave_requests (
                user_id,
                leave_type_id,
                from_date,
                to_date,
                days,
                reason
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [
                userId,
                numericLeaveTypeId,
                fromDate,
                toDate,
                leaveDays,
                reason?.trim() || null
            ]
        );

        await client.query("COMMIT");

        // Notify HR about the new leave request
        try {
            const employeeResult = await pool.query(
                "SELECT name, email FROM users WHERE id = $1",
                [req.user.id]
            );

            const hrResult = await pool.query(
                "SELECT email FROM users WHERE role = 'hr'"
            );

            const employee = employeeResult.rows[0];

            const hrEmails = hrResult.rows
                .map((hr) => hr.email)
                .filter(Boolean);

            if (hrEmails.length > 0) {
                const dashboardUrl = `${process.env.FRONTEND_URL}/`;

                const leaveReason = reason?.trim() || "Not provided";

                await sendEmail({
                    to: hrEmails.join(","),
                    subject: "New Leave Request Submitted",

                    text: `
Hello HR,

A new leave request has been submitted.

Employee: ${employee.name}
Email: ${employee.email}
Leave Type: ${leaveTypeResult.rows[0].name}
From: ${fromDate}
To: ${toDate}
Reason: ${leaveReason}

Please review the request in the HR dashboard.

View HR Dashboard: ${dashboardUrl}
            `,

                    html: `
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <h2>New Leave Request Submitted</h2>

                    <p>Hello HR,</p>

                    <p>A new leave request has been submitted.</p>

                    <table style="border-collapse: collapse; width: 100%; max-width: 500px;">
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>Employee</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${employee.name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>Email</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${employee.email}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>Leave Type</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${leaveTypeResult.rows[0].name}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>From</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${fromDate}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>To</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${toDate}</td>
                        </tr>
                        <tr>
                            <td style="padding: 8px; border: 1px solid #ddd;"><strong>Reason</strong></td>
                            <td style="padding: 8px; border: 1px solid #ddd;">${leaveReason}</td>
                        </tr>
                    </table>

                    <p>Please review this request in the HR dashboard.</p>

                    <a href="${dashboardUrl}"
                       style="
                           display: inline-block;
                           padding: 12px 20px;
                           background-color: #2563eb;
                           color: #ffffff;
                           text-decoration: none;
                           border-radius: 6px;
                           font-weight: bold;
                       ">
                        View HR Dashboard
                    </a>

                    <p style="margin-top: 24px;">Regards,<br>PTO Tracker</p>
                </div>
            `
                });
            }
        } catch (error) {
            console.error("HR notification failed:", error.message);
        }

        return res
            .status(201)
            .json(
                new ApiResponse(
                    201,
                    requestResult.rows[0],
                    "Leave request submitted successfully"
                )
            );

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
});


// HR: Get all leave requests
const getAllLeaves = asyncHandler(async (req, res) => {
    const result = await pool.query(
        `SELECT
            lr.id,
            u.id AS employee_id,
            u.name AS employee_name,
            u.email AS employee_email,
            lt.name AS leave_type,
            lr.from_date,
            lr.to_date,
            lr.days,
            lr.reason,
            lr.status,
            lr.created_at
         FROM leave_requests lr
         INNER JOIN users u
            ON lr.user_id = u.id
         INNER JOIN leave_types lt
            ON lr.leave_type_id = lt.id
         ORDER BY lr.created_at DESC`
    );

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                result.rows,
                "Leave requests fetched successfully"
            )
        );
});


// HR: Approve or reject leave request
const updateLeaveStatus = asyncHandler(async (req, res) => {
    const leaveId = Number(req.params.leaveId);
    const { status } = req.body;
    const hrId = req.user.id;

    if (!Number.isInteger(leaveId) || leaveId <= 0) {
        throw new ApiError(400, "Invalid leave request ID");
    }

    if (!["approved", "rejected"].includes(status)) {
        throw new ApiError(400, "Status must be approved or rejected");
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Lock the leave request
        const requestResult = await client.query(
            `SELECT id, status
             FROM leave_requests
             WHERE id = $1
             FOR UPDATE`,
            [leaveId]
        );

        if (requestResult.rowCount === 0) {
            throw new ApiError(404, "Leave request not found");
        }

        if (requestResult.rows[0].status !== "pending") {
            throw new ApiError(
                409,
                "This leave request has already been decided"
            );
        }

        // 2. Update decision
        const updateResult = await client.query(
            `UPDATE leave_requests
             SET status = $1,
                 decided_by = $2,
                 decided_at = NOW()
             WHERE id = $3
             RETURNING *`,
            [status, hrId, leaveId]
        );

        await client.query("COMMIT");

        // Notify employee about the leave decision
        try {
            const result = await pool.query(
                `SELECT
                    u.name,
                    u.email,
                    lt.name AS leave_type,
                    lr.from_date,
                    lr.to_date,
                    lr.days
                FROM leave_requests lr
                JOIN users u ON lr.user_id = u.id
                JOIN leave_types lt ON lr.leave_type_id = lt.id
                WHERE lr.id = $1`,
                [leaveId]
            );

            const leave = result.rows[0];

            if (leave?.email) {
                await sendEmail({
                    to: leave.email,
                    subject: `Leave Request ${status}`,
                    text: `
        Hello ${leave.name},

        Your leave request has been ${status}.

        Leave Type: ${leave.leave_type}
        From: ${leave.from_date}
        To: ${leave.to_date}
        Total Days: ${leave.days}

        Please check your dashboard for details.

        Regards,
        HR Team
                    `
                });
            }
        } catch (error) {
            console.error("Employee notification failed:", error.message);
        }

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    updateResult.rows[0],
                    `Leave request ${status} successfully`
                )
            );

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
});

// Employee: Get own leave request history
const getMyLeaves = asyncHandler(async (req, res) => {
    const result = await pool.query(
        `SELECT
            lr.id,
            lt.name AS leave_type,
            lr.from_date,
            lr.to_date,
            lr.days,
            lr.reason,
            lr.status,
            lr.created_at
         FROM leave_requests lr
         INNER JOIN leave_types lt
            ON lr.leave_type_id = lt.id
         WHERE lr.user_id = $1
         ORDER BY lr.created_at DESC`,
        [req.user.id]
    );

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                result.rows,
                "Your leave requests fetched successfully"
            )
        );
});

export {
    createLeave,
    getAllLeaves,
    updateLeaveStatus,
    getMyLeaves
};
