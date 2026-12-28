import { pool } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";

// Existing date validation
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

// Employee submits a leave request
const createLeaveRequest = async ({
    userId,
    leaveTypeId,
    fromDate,
    toDate,
    reason
}) => {
    if (!Number.isInteger(userId) || userId <= 0) {
        throw new ApiError(400, "Invalid employee ID");
    }

    if (!Number.isInteger(leaveTypeId) || leaveTypeId <= 0) {
        throw new ApiError(400, "Invalid leave type");
    }

    if (!isValidDate(fromDate) || !isValidDate(toDate)) {
        throw new ApiError(400, "Invalid date format. Use YYYY-MM-DD");
    }

    if (fromDate > toDate) {
        throw new ApiError(400, "End date cannot be before start date");
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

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

        const dateResult = await client.query(
            "SELECT CURRENT_DATE::text AS today"
        );

        if (fromDate < dateResult.rows[0].today) {
            throw new ApiError(400, "Leave cannot be requested for past dates");
        }

        const leaveTypeResult = await client.query(
            `SELECT id, annual_quota
             FROM leave_types
             WHERE id = $1`,
            [leaveTypeId]
        );

        if (leaveTypeResult.rowCount === 0) {
            throw new ApiError(404, "Leave type not found");
        }

        const annualQuota = leaveTypeResult.rows[0].annual_quota;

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

        const balanceResult = await client.query(
            `SELECT COALESCE(SUM(days), 0)::int AS used_days
             FROM leave_requests
             WHERE user_id = $1
               AND leave_type_id = $2
               AND status IN ('pending', 'approved')`,
            [userId, leaveTypeId]
        );

        const usedDays = balanceResult.rows[0].used_days;
        const remainingDays = annualQuota - usedDays;

        if (leaveDays > remainingDays) {
            throw new ApiError(
                400,
                `Insufficient leave balance. Available days: ${remainingDays}`
            );
        }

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
                leaveTypeId,
                fromDate,
                toDate,
                leaveDays,
                reason?.trim() || null
            ]
        );

        await client.query("COMMIT");

        return requestResult.rows[0];

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
};

// HR fetches all employee leave requests
const getAllLeaveRequests = async () => {
    const result = await pool.query(
        `SELECT
            lr.id,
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

    return result.rows;
};

export {
    createLeaveRequest,
    getAllLeaveRequests
};
