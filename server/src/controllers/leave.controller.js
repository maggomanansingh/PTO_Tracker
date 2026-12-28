import { createLeaveRequest } from "../services/leave.service.js";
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

export { createLeave };