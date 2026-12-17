// Android waitlist: who signed up on getfillr.app, and a CSV export for the
// launch email.
//
// Loads after app.js, notifications.js and fuel.js and reuses app.js's
// `adminFetch`, `safeJson` and `formatDate` from the shared global scope.

const waitlistState = {
    entries: [],
    loading: false
};

const waitlistElements = {
    panel: document.getElementById("waitlistPanel"),
    stats: document.getElementById("waitlistStats"),
    status: document.getElementById("waitlistStatus"),
    table: document.getElementById("waitlistTable"),
    refreshButton: document.getElementById("waitlistRefreshButton"),
    exportButton: document.getElementById("waitlistExportButton")
};

function setWaitlistStatus(message, kind = "") {
    waitlistElements.status.textContent = message;
    waitlistElements.status.className = kind ? `status ${kind}` : "status";
}

async function loadWaitlist() {
    if (waitlistState.loading) return;
    waitlistState.loading = true;
    waitlistElements.refreshButton.disabled = true;
    setWaitlistStatus("Loading waitlist…");

    try {
        const response = await adminFetch("/admin/waitlist?platform=android");

        if (response.status === 401) {
            setWaitlistStatus("Invalid admin key.", "error");
            return;
        }

        if (response.status === 404) {
            setWaitlistStatus("This backend doesn't have the waitlist endpoints yet. Deploy the android-waitlist backend first.", "error");
            return;
        }

        const payload = await safeJson(response);

        if (!response.ok || !payload || !Array.isArray(payload.entries)) {
            setWaitlistStatus("Could not load the waitlist.", "error");
            return;
        }

        waitlistState.entries = payload.entries;
        renderWaitlist(payload);
        setWaitlistStatus(payload.total ? "" : "Nobody on the list yet. Signups from the website will appear here.");
    } catch {
        setWaitlistStatus("Backend unavailable. Check the API URL and network connection.", "error");
    } finally {
        waitlistState.loading = false;
        waitlistElements.refreshButton.disabled = false;
    }
}

function renderWaitlist(payload) {
    waitlistElements.stats.replaceChildren(
        waitlistStat("On the list", payload.total),
        waitlistStat("Last 7 days", payload.lastSevenDays),
        ...Object.entries(payload.bySource || {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([source, count]) => waitlistStat(`From ${source}`, count))
    );

    const body = waitlistElements.table.querySelector("tbody");
    body.replaceChildren(...payload.entries.map((entry) => {
        const row = document.createElement("tr");
        for (const value of [entry.email, entry.source || "–", formatDate(entry.createdAt)]) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.append(cell);
        }
        return row;
    }));

    waitlistElements.table.classList.toggle("hidden", payload.entries.length === 0);
    waitlistElements.exportButton.disabled = payload.entries.length === 0;
}

function waitlistStat(label, value) {
    const card = document.createElement("div");
    card.className = "waitlistStat";
    const number = document.createElement("strong");
    number.textContent = String(value ?? 0);
    const caption = document.createElement("span");
    caption.textContent = label;
    card.append(number, caption);
    return card;
}

function csvCell(value) {
    const text = String(value ?? "");
    // Quote everything, and neutralise a leading formula character so a
    // spreadsheet opening the export never runs a typed-in formula.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}

function exportWaitlist() {
    const lines = [["email", "source", "joined_at"].map(csvCell).join(",")];
    for (const entry of waitlistState.entries) {
        lines.push([entry.email, entry.source || "", entry.createdAt].map(csvCell).join(","));
    }

    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `fillr-android-waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

waitlistElements.refreshButton.addEventListener("click", loadWaitlist);
waitlistElements.exportButton.addEventListener("click", exportWaitlist);

document.getElementById("disconnectButton").addEventListener("click", () => {
    waitlistState.entries = [];
    waitlistElements.stats.replaceChildren();
    waitlistElements.table.querySelector("tbody").replaceChildren();
    waitlistElements.table.classList.add("hidden");
    waitlistElements.exportButton.disabled = true;
    setWaitlistStatus("");
});
