
const $ = (id) => document.getElementById(id);

const API_URL = "/api/v1";

let currentUser = null;

// Display messages
const showMessage = (message) => {
    $("message").textContent = message;
};

// API request handler
const api = async (endpoint, method = "GET", body = null, retry = true) => {
    const options = {
        method,
        credentials: "same-origin",
        headers: {}
    };

    if (body) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_URL}${endpoint}`, options);

    const result = await response.json().catch(() => ({}));

    // Try refreshing the access token once
    if (
        response.status === 401 &&
        retry &&
        !["/auth/login", "/auth/register", "/auth/refresh-token"].includes(endpoint)
    ) {
        await refreshSession();
        return api(endpoint, method, body, false);
    }

    if (!response.ok) {
        throw new Error(result.message || "Something went wrong");
    }

    return result;
};

// Restore session using refresh token
const refreshSession = async () => {
    const result = await api(
        "/auth/refresh-token",
        "POST",
        null,
        false
    );

    return result.data;
};

// Show application after authentication
const showApplication = (user) => {
    currentUser = user;

    $("authSection").classList.add("hidden");
    $("appSection").classList.remove("hidden");

    $("userName").textContent = user.name;
    $("userRole").textContent = user.role;

    if (user.role === "employee") {
        $("leaveSection").classList.remove("hidden");
        $("hrSection").classList.add("hidden");
    } else {
        $("leaveSection").classList.add("hidden");
        $("hrSection").classList.remove("hidden");
    }

    showMessage("");
};

// Login
$("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = Object.fromEntries(
            new FormData(event.target)
        );

        const result = await api(
            "/auth/login",
            "POST",
            formData,
            false
        );

        showApplication(result.data.user);

        event.target.reset();

    } catch (error) {
        showMessage(error.message);
    }
});

// Employee registration
$("registerForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = Object.fromEntries(
            new FormData(event.target)
        );

        await api(
            "/auth/register",
            "POST",
            formData,
            false
        );

        showMessage("Registration successful. Please login.");

        event.target.reset();

    } catch (error) {
        showMessage(error.message);
    }
});

// Submit leave request
$("leaveForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
        const formData = Object.fromEntries(
            new FormData(event.target)
        );

        formData.leaveTypeId = Number(formData.leaveTypeId);

        await api(
            "/leaves",
            "POST",
            formData
        );

        showMessage("Leave request submitted successfully.");

        event.target.reset();

    } catch (error) {
        showMessage(error.message);
    }
});

// Logout
$("logoutButton").addEventListener("click", async () => {
    try {
        await api("/auth/logout", "POST");

        currentUser = null;

        $("appSection").classList.add("hidden");
        $("authSection").classList.remove("hidden");

        showMessage("Logged out successfully.");

    } catch (error) {
        showMessage(error.message);
    }
});

// Restore previous login session
const initializeApp = async () => {
    try {
        const data = await refreshSession();

        showApplication(data.user);

    } catch (error) {
        $("authSection").classList.remove("hidden");
        $("appSection").classList.add("hidden");
    }
};

initializeApp();
