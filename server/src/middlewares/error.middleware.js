import { ApiError } from "../utils/ApiError.js";

const errorHandler = (err, req, res, next) => {
    console.error("API Error:", err);

    let statusCode = 500;
    let message = "Internal server error. Please try again later.";

    // Custom application errors
    if (err instanceof ApiError) {
        statusCode = err.statusCode;
        message = err.message;
    }

    // PostgreSQL errors
    else if (err.code) {
        switch (err.code) {
            case "23505":
                statusCode = 409;
                message = "This record already exists.";
                break;

            case "23503":
                statusCode = 400;
                message = "The requested related record does not exist.";
                break;

            case "23502":
            case "23514":
                statusCode = 400;
                message = "Invalid or incomplete data provided.";
                break;

            case "40001":
            case "40P01":
                statusCode = 503;
                message = "The request could not be completed due to a temporary database conflict. Please try again.";
                break;

            default:
                statusCode = 500;
                message = "A database error occurred. Please try again later.";
        }
    }

    // Invalid JSON request body
    else if (err instanceof SyntaxError && err.status === 400) {
        statusCode = 400;
        message = "Invalid request data.";
    }

    return res.status(statusCode).json({
        success: false,
        statusCode,
        message,
        data: null
    });
};

export { errorHandler };
