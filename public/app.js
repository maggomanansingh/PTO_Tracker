const API_URL = "/api/v1";

const PAGE_SIZE = 10;

let hrRequests = [];
let myLeaveRequests = [];

let hrCurrentPage = 1;
let myLeavesCurrentPage = 1;

const refreshLeavesButton = document.getElementById("refreshLeavesButton");
const downloadExcelButton = document.getElementById("downloadExcelButton");
const leaveRequestsBody = document.getElementById("leaveRequestsBody");
const hrMessage = document.getElementById("hrMessage");

const refreshMyLeavesButton = document.getElementById("refreshMyLeavesButton");
const myLeavesBody = document.getElementById("myLeavesBody");
const myLeavesMessage = document.getElementById("myLeavesMessage");

const message = document.getElementById("message");
const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const leaveForm = document.getElementById("leaveForm");

const userName = document.getElementById("userName");
const userRole = document.getElementById("userRole");
const logoutButton = document.getElementById("logoutButton");

const leaveSection = document.getElementById("leaveSection");
const hrSection = document.getElementById("hrSection");

// Handle unexpected JavaScript errors
window.addEventListener("error", (event) => {
    console.error("Frontend error:", event.error);

    showGlobalError(
        "Something went wrong. Please refresh the page and try again."
    );
});

// Handle unhandled Promise rejections
window.addEventListener("unhandledrejection", (event) => {
    console.error("Unhandled promise rejection:", event.reason);

    showGlobalError(
        "An unexpected operation failed. Please try again."
    );
});

// Display a global error message
function showGlobalError(message) {
    // Remove any previously displayed global error
    const existingError = document.getElementById("globalErrorMessage");

    if (existingError) {
        existingError.remove();
    }

    const errorContainer = document.createElement("div");

    errorContainer.id = "globalErrorMessage";
    errorContainer.className = "global-error-message";
    errorContainer.setAttribute("role", "alert");
    errorContainer.setAttribute("aria-live", "assertive");

    const errorText = document.createElement("span");
    errorText.textContent = message;

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", "Dismiss error");

    closeButton.addEventListener("click", () => {
        errorContainer.remove();
    });

    errorContainer.append(errorText, closeButton);

    document.body.appendChild(errorContainer);
}

const showMessage = (text, isError = false) => {
    message.textContent = text;
    message.style.color = isError ? "red" : "green";
};

const apiRequest = async (endpoint, options = {}) => {
    let response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    // Retry once if the access token has expired
    if (response.status === 401 && endpoint !== "/auth/refresh-token") {
        const refreshResponse = await fetch(
            `${API_URL}/auth/refresh-token`,
            {
                method: "POST",
                credentials: "same-origin"
            }
        );

        if (refreshResponse.ok) {
            response = await fetch(`${API_URL}${endpoint}`, {
                ...options,
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json",
                    ...options.headers
                }
            });
        }
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error(
            "Unable to process the server response. Please check the backend connection."
        );
    }

    if (!response.ok) {
        throw new Error(result.message || "Something went wrong.");
    }

    return result;
};

const renderPagination = (
    containerId,
    currentPage,
    totalItems,
    onPageChange
) => {
    const container = document.getElementById(containerId);
    const totalPages = Math.ceil(totalItems / PAGE_SIZE);

    container.innerHTML = "";

    if (totalPages <= 1) return;

    const info = document.createElement("span");
    info.className = "pagination-info";
    info.textContent = `Page ${currentPage} of ${totalPages}`;

    const previousButton = document.createElement("button");
    previousButton.textContent = "Previous";
    previousButton.className = "secondary-button";
    previousButton.disabled = currentPage === 1;

    previousButton.addEventListener("click", () => {
        onPageChange(currentPage - 1);
    });

    const nextButton = document.createElement("button");
    nextButton.textContent = "Next";
    nextButton.className = "secondary-button";
    nextButton.disabled = currentPage === totalPages;

    nextButton.addEventListener("click", () => {
        onPageChange(currentPage + 1);
    });

    container.append(previousButton, info, nextButton);
};

const showDashboard = (user) => {
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");

    userName.textContent = user.name;
    userRole.textContent = user.role;

    leaveSection.classList.toggle("hidden", user.role !== "employee");
    hrSection.classList.toggle("hidden", user.role !== "hr");

    if (user.role === "hr") {
        fetchLeaveRequests();
    }

    if (user.role === "employee") {
        fetchMyLeaves();
    }
};

const showAuth = () => {
    appSection.classList.add("hidden");
    authSection.classList.remove("hidden");
};

const fetchLeaveRequests = async () => {
    try {
        hrMessage.textContent = "Loading requests...";

        const result = await apiRequest("/leaves");
        hrRequests = result.data;

        const totalPages = Math.ceil(hrRequests.length / PAGE_SIZE);
        hrCurrentPage = Math.min(
            hrCurrentPage,
            Math.max(totalPages, 1)
        );

        leaveRequestsBody.innerHTML = "";

        if (hrRequests.length === 0) {
            leaveRequestsBody.innerHTML = `
                <tr>
                    <td colspan="10">No leave requests found.</td>
                </tr>
            `;

            document.getElementById("leaveRequestsPagination").innerHTML = "";
            hrMessage.textContent = "";
            return;
        }

        const startIndex = (hrCurrentPage - 1) * PAGE_SIZE;
        const paginatedRequests = hrRequests.slice(
            startIndex,
            startIndex + PAGE_SIZE
        );

        paginatedRequests.forEach((request) => {
            const row = document.createElement("tr");

            const values = [
                request.employee_name,
                request.employee_email,
                request.leave_type,
                request.from_date,
                request.to_date,
                request.days,
                request.reason || "-",
                request.status,
                new Date(request.created_at).toLocaleString()
            ];

            values.forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            const actionCell = document.createElement("td");

            if (request.status === "pending") {
                const approveButton = document.createElement("button");
                approveButton.textContent = "Approve";

                approveButton.addEventListener("click", () => {
                    updateLeaveStatus(request.id, "approved");
                });

                const rejectButton = document.createElement("button");
                rejectButton.textContent = "Reject";

                rejectButton.addEventListener("click", () => {
                    updateLeaveStatus(request.id, "rejected");
                });

                actionCell.append(approveButton, rejectButton);
            } else {
                actionCell.textContent = "No action";
            }

            row.appendChild(actionCell);
            leaveRequestsBody.appendChild(row);
        });

        renderPagination(
            "leaveRequestsPagination",
            hrCurrentPage,
            hrRequests.length,
            (page) => {
                hrCurrentPage = page;
                fetchLeaveRequests();
            }
        );

        hrMessage.textContent = "Leave requests loaded successfully.";

    } catch (error) {
        hrMessage.textContent = error.message;
    }
};

const downloadLeaveRequestsExcel = () => {
    if (hrRequests.length === 0) {
        hrMessage.textContent = "No leave requests available to download.";
        return;
    }

    const excelData = hrRequests.map((request) => ({
        "Employee Name": request.employee_name,
        "Employee ID": request.employee_id,
        "Employee Email": request.employee_email,
        "From Date": request.from_date,
        "To Date": request.to_date,
        "Reason": request.reason || "-",
        "Status": request.status
    }));

    const worksheet = XLSX.utils.json_to_sheet(excelData);

    worksheet["!cols"] = [
        { wch: 22 },
        { wch: 15 },
        { wch: 30 },
        { wch: 15 },
        { wch: 15 },
        { wch: 35 },
        { wch: 15 }
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "Leave Requests"
    );

    XLSX.writeFile(workbook, "PTO_Leave_Requests.xlsx");

    hrMessage.textContent = "Excel file downloaded successfully.";
};

// Employee: Fetch own leave history
const fetchMyLeaves = async () => {
    try {
        myLeavesMessage.textContent = "Loading leave history...";

        const result = await apiRequest("/leaves/my-requests");
        myLeaveRequests = result.data;

        const totalPages = Math.ceil(myLeaveRequests.length / PAGE_SIZE);
        myLeavesCurrentPage = Math.min(
            myLeavesCurrentPage,
            Math.max(totalPages, 1)
        );

        myLeavesBody.innerHTML = "";

        if (myLeaveRequests.length === 0) {
            myLeavesBody.innerHTML = `
                <tr>
                    <td colspan="7">No leave requests found.</td>
                </tr>
            `;

            document.getElementById("myLeavesPagination").innerHTML = "";
            myLeavesMessage.textContent = "";
            return;
        }

        const startIndex = (myLeavesCurrentPage - 1) * PAGE_SIZE;
        const paginatedRequests = myLeaveRequests.slice(
            startIndex,
            startIndex + PAGE_SIZE
        );

        paginatedRequests.forEach((request) => {
            const row = document.createElement("tr");

            const values = [
                request.leave_type,
                request.from_date,
                request.to_date,
                request.days,
                request.reason || "-",
                request.status,
                new Date(request.created_at).toLocaleString()
            ];

            values.forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            myLeavesBody.appendChild(row);
        });

        renderPagination(
            "myLeavesPagination",
            myLeavesCurrentPage,
            myLeaveRequests.length,
            (page) => {
                myLeavesCurrentPage = page;
                fetchMyLeaves();
            }
        );

        myLeavesMessage.textContent = "Leave history loaded successfully.";

    } catch (error) {
        myLeavesMessage.textContent = error.message;
    }
};

const updateLeaveStatus = async (leaveId, status) => {
    const confirmed = confirm(
        `Are you sure you want to ${status} this leave request?`
    );

    if (!confirmed) return;

    try {
        hrMessage.textContent = "Updating leave request...";

        await apiRequest(`/leaves/${leaveId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status })
        });

        hrMessage.textContent = `Leave request ${status} successfully.`;

        await fetchLeaveRequests();

    } catch (error) {
        hrMessage.textContent = error.message;
    }
};

refreshLeavesButton.addEventListener("click", fetchLeaveRequests);

downloadExcelButton.addEventListener("click", downloadLeaveRequestsExcel);

refreshMyLeavesButton.addEventListener("click", fetchMyLeaves);

// Login
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = new FormData(loginForm);

        const result = await apiRequest("/auth/login", {
            method: "POST",
            body: JSON.stringify({
                email: formData.get("email"),
                password: formData.get("password")
            })
        });

        showDashboard(result.data.user);
        showMessage("Login successful");
    } catch (error) {
        showMessage(error.message, true);
    }
});

// Registration
registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = new FormData(registerForm);

        await apiRequest("/auth/register", {
            method: "POST",
            body: JSON.stringify({
                name: formData.get("name"),
                email: formData.get("email"),
                password: formData.get("password")
            })
        });

        showMessage("Registration successful. Please log in.");
        registerForm.reset();
    } catch (error) {
        showMessage(error.message, true);
    }
});

// Employee: Submit leave request
leaveForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = new FormData(leaveForm);

        await apiRequest("/leaves", {
            method: "POST",
            body: JSON.stringify({
                leaveTypeId: Number(formData.get("leaveTypeId")),
                fromDate: formData.get("fromDate"),
                toDate: formData.get("toDate"),
                reason: formData.get("reason")
            })
        });

        showMessage("Leave request submitted successfully");
        await fetchMyLeaves();
        leaveForm.reset();
    } catch (error) {
        showMessage(error.message, true);
    }
});

// Logout
logoutButton.addEventListener("click", async () => {
    try {
        await apiRequest("/auth/logout", {
            method: "POST"
        });

        showAuth();
        showMessage("Logged out successfully");
    } catch (error) {
        showMessage(error.message, true);
    }
});

// Restore existing session
const initializeApp = async () => {
    try {
        const result = await apiRequest("/auth/refresh-token", {
            method: "POST"
        });

        if (result.data?.user) {
            showDashboard(result.data.user);
        } else {
            showAuth();
        }
    } catch {
        showAuth();
    }
};

initializeApp();