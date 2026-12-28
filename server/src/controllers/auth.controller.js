import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";

import { pool } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/"
};

const generateAccessToken = (user) => {
    return jwt.sign(
        {
            id: user.id,
            role: user.role
        },
        process.env.ACCESS_TOKEN_SECRET,
        {
            expiresIn: process.env.ACCESS_TOKEN_EXPIRY || "15m"
        }
    );
};

const generateRefreshToken = () => {
    return crypto.randomBytes(64).toString("hex");
};

const hashRefreshToken = (token) => {
    return crypto
        .createHash("sha256")
        .update(token)
        .digest("hex");
};

// Register employee
const registerEmployee = asyncHandler(async (req, res) => {
    let { name, email, password } = req.body;

    if (
        typeof name !== "string" ||
        typeof email !== "string" ||
        typeof password !== "string"
    ) {
        throw new ApiError(400, "Invalid registration details");
    }

    name = name.trim();
    email = email.trim().toLowerCase();

    if (!name || !email || !password) {
        throw new ApiError(400, "All fields are required");
    }

    if (name.length > 100 || email.length > 255) {
        throw new ApiError(400, "Name or email is too long");
    }

    if (password.length < 8 || password.length > 72) {
        throw new ApiError(
            400,
            "Password must contain between 8 and 72 characters"
        );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    try {
        const result = await pool.query(
            `INSERT INTO users (name, email, password_hash, role)
             VALUES ($1, $2, $3, 'employee')
             RETURNING id, name, email, role`,
            [name, email, passwordHash]
        );

        return res.status(201).json(
            new ApiResponse(
                201,
                result.rows[0],
                "Employee registered successfully"
            )
        );

    } catch (error) {
        if (error.code === "23505") {
            throw new ApiError(409, "Email is already registered");
        }

        throw error;
    }
});

// Login employee or HR
const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() ||
        !password
    ) {
        throw new ApiError(400, "Email and password are required");
    }

    const result = await pool.query(
        `SELECT id, name, email, password_hash, role
         FROM users
         WHERE email = $1`,
        [email.trim().toLowerCase()]
    );

    if (result.rowCount === 0) {
        throw new ApiError(401, "Invalid email or password");
    }

    const user = result.rows[0];

    const isPasswordValid = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!isPasswordValid) {
        throw new ApiError(401, "Invalid email or password");
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken();

    const refreshTokenExpiryDays = Number(
        process.env.REFRESH_TOKEN_EXPIRY_DAYS || 7
    );

    if (
        !Number.isInteger(refreshTokenExpiryDays) ||
        refreshTokenExpiryDays <= 0
    ) {
        throw new ApiError(500, "Invalid refresh token configuration");
    }

    const refreshTokenExpiry = new Date(
        Date.now() + refreshTokenExpiryDays * 24 * 60 * 60 * 1000
    );

    await pool.query(
        `INSERT INTO refresh_tokens (token_hash, user_id, expires_at)
         VALUES ($1, $2, $3)`,
        [hashRefreshToken(refreshToken), user.id, refreshTokenExpiry]
    );

    const loggedInUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
    };

    return res
        .status(200)
        .cookie("accessToken", accessToken, {
            ...cookieOptions,
            maxAge: 15 * 60 * 1000
        })
        .cookie("refreshToken", refreshToken, {
            ...cookieOptions,
            maxAge: refreshTokenExpiryDays * 24 * 60 * 60 * 1000
        })
        .json(
            new ApiResponse(
                200,
                { user: loggedInUser },
                "Login successful"
            )
        );
});

// Refresh access token and rotate refresh token
const refreshAccessToken = asyncHandler(async (req, res) => {
    const incomingRefreshToken = req.cookies?.refreshToken;

    if (!incomingRefreshToken) {
        throw new ApiError(401, "Refresh token is required");
    }

    const refreshTokenHash = hashRefreshToken(incomingRefreshToken);

    const refreshTokenExpiryDays = Number(
        process.env.REFRESH_TOKEN_EXPIRY_DAYS || 7
    );

    if (
        !Number.isInteger(refreshTokenExpiryDays) ||
        refreshTokenExpiryDays <= 0
    ) {
        throw new ApiError(500, "Invalid refresh token configuration");
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const tokenResult = await client.query(
            `SELECT user_id
             FROM refresh_tokens
             WHERE token_hash = $1
               AND expires_at > NOW()
             FOR UPDATE`,
            [refreshTokenHash]
        );

        if (tokenResult.rowCount === 0) {
            throw new ApiError(401, "Invalid or expired refresh token");
        }

        const userResult = await client.query(
            `SELECT id, name, email, role
             FROM users
             WHERE id = $1`,
            [tokenResult.rows[0].user_id]
        );

        if (userResult.rowCount === 0) {
            throw new ApiError(401, "User no longer exists");
        }

        const user = userResult.rows[0];

        const newAccessToken = generateAccessToken(user);
        const newRefreshToken = generateRefreshToken();

        const newRefreshTokenExpiry = new Date(
            Date.now() + refreshTokenExpiryDays * 24 * 60 * 60 * 1000
        );

        await client.query(
            `DELETE FROM refresh_tokens
             WHERE token_hash = $1`,
            [refreshTokenHash]
        );

        await client.query(
            `INSERT INTO refresh_tokens (token_hash, user_id, expires_at)
             VALUES ($1, $2, $3)`,
            [
                hashRefreshToken(newRefreshToken),
                user.id,
                newRefreshTokenExpiry
            ]
        );

        await client.query("COMMIT");

        return res
            .status(200)
            .cookie("accessToken", newAccessToken, {
                ...cookieOptions,
                maxAge: 15 * 60 * 1000
            })
            .cookie("refreshToken", newRefreshToken, {
                ...cookieOptions,
                maxAge: refreshTokenExpiryDays * 24 * 60 * 60 * 1000
            })
            .json(
                new ApiResponse(
                    200,
                    { user },
                    "Access token refreshed successfully"
                )
            );

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
});

// Logout user
const logoutUser = asyncHandler(async (req, res) => {
    const incomingRefreshToken = req.cookies?.refreshToken;

    if (incomingRefreshToken) {
        await pool.query(
            `DELETE FROM refresh_tokens
             WHERE token_hash = $1`,
            [hashRefreshToken(incomingRefreshToken)]
        );
    }

    return res
        .clearCookie("accessToken", cookieOptions)
        .clearCookie("refreshToken", cookieOptions)
        .status(200)
        .json(
            new ApiResponse(
                200,
                {},
                "Logout successful"
            )
        );
});

export {
    registerEmployee,
    loginUser,
    refreshAccessToken,
    logoutUser
};
