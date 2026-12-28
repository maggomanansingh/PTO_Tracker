import {
    createLeaveRequest,
    getAllLeaveRequests
} from "../services/leave.service.js";

import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const createLeave = asyncHandler(async (req, res) => {
    const { leaveTypeId, fromDate, toDate, reason } = req.body;

    const leaveRequest = await createLeaveRequest({
        userId: req.user.id,
        leaveTypeId: Number(leaveTypeId),
        fromDate,
        toDate,
        reason
    });

    return res
        .status(201)
        .json(
            new ApiResponse(
                201,
                leaveRequest,
                "Leave request submitted successfully"
            )
        );
});

// HR: Get all employee leave requests
const getAllLeaves = asyncHandler(async (req, res) => {
    const leaveRequests = await getAllLeaveRequests();

    return res
        .status(200)
        .json(
            new ApiResponse(
                200,
                leaveRequests,
                "Leave requests fetched successfully"
            )
        );
});

export { createLeave, getAllLeaves };