// Fuel price lookup and government API status checks.
//
// Loads after app.js and notifications.js and reuses app.js's `state`,
// `adminFetch`, `safeJson` and `formatDate` from the shared global scope.

const fuelState = {
    sources: [],
    lastResult: null,
    searching: false,
    checking: new Set()
};

const fuelElements = {
    searchForm: document.getElementById("fuelSearchForm"),
    queryInput: document.getElementById("fuelQueryInput"),
    stateSelect: document.getElementById("fuelStateSelect"),
    fuelSelect: document.getElementById("fuelTypeSelect"),
    searchButton: document.getElementById("fuelSearchButton"),
    searchStatus: document.getElementById("fuelSearchStatus"),
    sourceNotes: document.getElementById("fuelSourceNotes"),
    results: document.getElementById("fuelResults"),
    sourceList: document.getElementById("fuelSourceList"),
    checkAllButton: document.getElementById("checkAllFuelApisButton"),
    apiStatus: document.getElementById("fuelApiStatus")
};

const FUEL_STATUS_LABELS = {
    active: "active",
    stale: "stale data",
    empty: "no data",
    error: "not responding",
    not_configured: "not configured"
};

// A price this old is flagged in the results: every scheme expects retailers
// to report changes within a day or so.
const OLD_PRICE_MS = 7 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- API status

async function loadFuelSources() {
    try {
        const response = await adminFetch("/admin/fuel/sources");

        if (response.status === 401) {
            setFuelApiStatus("Invalid admin key.", "error");
            return;
        }

        if (response.status === 404) {
            setFuelApiStatus("This backend doesn't have the fuel admin endpoints yet. Deploy the latest backend first.", "error");
            return;
        }

        const payload = await safeJson(response);

        if (!response.ok || !payload || !Array.isArray(payload.sources)) {
            setFuelApiStatus("Could not load the fuel API list.", "error");
            return;
        }

        fuelState.sources = payload.sources;
        fillStateSelect(payload.sources);
        renderFuelSources();
        setFuelApiStatus("");
    } catch {
        setFuelApiStatus("Backend unavailable. Check the API URL and network connection.", "error");
    }
}

function fillStateSelect(sources) {
    const current = fuelElements.stateSelect.value;
    fuelElements.stateSelect.replaceChildren(new Option("All states", ""));

    for (const source of sources) {
        const option = new Option(source.state, source.id);
        option.disabled = !source.configured;
        fuelElements.stateSelect.append(option);
    }

    fuelElements.stateSelect.value = current;
}

function renderFuelSources() {
    fuelElements.sourceList.replaceChildren(
        ...fuelState.sources.map((source) => renderSourceCard(source))
    );
}

function renderSourceCard(source) {
    const check = source.lastCheck;
    const card = document.createElement("article");
    card.className = "sourceCard";

    const heading = document.createElement("div");
    heading.className = "historyHeading";

    const title = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = source.name;
    const state = document.createElement("div");
    state.className = "stationMeta";
    state.textContent = source.state;
    title.append(name, state);

    const status = !source.configured
        ? "not_configured"
        : check?.status ?? null;
    const pill = document.createElement("span");
    pill.className = `pill ${status ?? ""}`;
    pill.textContent = status ? FUEL_STATUS_LABELS[status] ?? status : "not checked";

    heading.append(title, pill);
    card.append(heading);

    const details = document.createElement("dl");
    details.className = "details";
    const detail = (label, value) => {
        if (value == null || value === "") return;
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        details.append(term, description);
    };

    if (check && check.status !== "not_configured") {
        detail("Checked", formatDate(check.checkedAt));
        if (check.httpStatus) detail("HTTP", check.httpStatus);
        if (Number.isFinite(check.latencyMs)) detail("Response", `${check.latencyMs} ms`);
        if (Number.isFinite(check.records)) {
            detail("Returned", `${new Intl.NumberFormat().format(check.records)} ${check.recordLabel || "records"}`);
        }
        if (check.newestUpdate) detail("Newest price", `${formatDate(check.newestUpdate)} (${formatAge(check.newestUpdate)})`);
        if (check.endpoint) detail("Endpoint", check.endpoint);
    }

    if (source.configured) {
        detail("Cache filled", source.lastFetchedAt ? `${formatDate(source.lastFetchedAt)} (${formatAge(source.lastFetchedAt)})` : "Not yet");
    }

    if (details.childElementCount) {
        card.append(details);
    }

    const messageText = !source.configured
        ? `${source.configMessage || "Missing credentials."} Add it to the backend's environment variables (Railway) to turn this source on.`
        : check?.message;

    if (messageText) {
        const message = document.createElement("p");
        message.className = `sourceMessage ${check?.ok === false || !source.configured ? "error" : "muted"}`;
        message.textContent = messageText;
        card.append(message);
    }

    if (check?.fromCooldown && check.retryAfterSeconds) {
        const cooldown = document.createElement("p");
        cooldown.className = "sourceMessage muted";
        cooldown.textContent = `Showing the last result. Can be re-checked in ${formatSeconds(check.retryAfterSeconds)}.`;
        card.append(cooldown);
    }

    if (source.note) {
        const note = document.createElement("p");
        note.className = "sourceMessage muted";
        note.textContent = source.note;
        card.append(note);
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary small";
    button.textContent = fuelState.checking.has(source.id) ? "Checking..." : "Check API";
    button.disabled = !source.configured || fuelState.checking.has(source.id);
    button.addEventListener("click", () => checkFuelSources([source.id]));
    card.append(button);

    return card;
}

async function checkFuelSources(ids) {
    ids.forEach((id) => fuelState.checking.add(id));
    fuelElements.checkAllButton.disabled = true;
    renderFuelSources();
    setFuelApiStatus(ids.length > 1 ? "Checking every API..." : "Checking...");

    try {
        const path = ids.length === 1
            ? `/admin/fuel/sources/${encodeURIComponent(ids[0])}/check`
            : "/admin/fuel/sources/check";
        const response = await adminFetch(path, {
            method: "POST",
            body: JSON.stringify(ids.length === 1 ? {} : { ids })
        });
        const payload = await safeJson(response);

        if (response.status === 401) {
            setFuelApiStatus("Invalid admin key.", "error");
            return;
        }

        if (!response.ok || !payload) {
            setFuelApiStatus(payload?.message || "The check could not be run.", "error");
            return;
        }

        const results = payload.results || (payload.result ? [payload.result] : []);

        for (const result of results) {
            const source = fuelState.sources.find((entry) => entry.id === result.id);
            if (source) source.lastCheck = result;
        }

        const failing = results.filter((result) => !result.ok);
        setFuelApiStatus(
            failing.length
                ? `${failing.length} of ${results.length} need attention: ${failing.map((result) => result.state).join(", ")}.`
                : `${results.length === 1 ? "API is" : `All ${results.length} APIs are`} responding.`,
            failing.length ? "error" : "success"
        );
    } catch {
        setFuelApiStatus("Backend unavailable. Check the API URL and network connection.", "error");
    } finally {
        ids.forEach((id) => fuelState.checking.delete(id));
        fuelElements.checkAllButton.disabled = false;
        // Picks up the refreshed "cache filled" times, since a check writes
        // its fresh payload into the cache.
        await loadFuelSources();
    }
}

fuelElements.checkAllButton.addEventListener("click", () => {
    const ids = fuelState.sources.filter((source) => source.configured).map((source) => source.id);
    if (!ids.length) {
        setFuelApiStatus("No fuel APIs are configured on this backend.", "error");
        return;
    }
    checkFuelSources(ids);
});

// -------------------------------------------------------------------- search

fuelElements.searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await searchFuelPrices();
});

fuelElements.fuelSelect.addEventListener("change", () => {
    if (fuelState.lastResult && fuelElements.queryInput.value.trim().length >= 2) {
        searchFuelPrices();
    }
});

fuelElements.stateSelect.addEventListener("change", () => {
    if (fuelState.lastResult && fuelElements.queryInput.value.trim().length >= 2) {
        searchFuelPrices();
    }
});

async function searchFuelPrices() {
    if (fuelState.searching) return;

    const query = fuelElements.queryInput.value.trim();
    if (query.length < 2) {
        setFuelSearchStatus("Enter at least 2 characters.", "error");
        return;
    }

    const params = new URLSearchParams({ q: query });
    if (fuelElements.stateSelect.value) params.set("state", fuelElements.stateSelect.value);
    if (fuelElements.fuelSelect.value) params.set("fuel", fuelElements.fuelSelect.value);

    fuelState.searching = true;
    fuelElements.searchButton.disabled = true;
    setFuelSearchStatus(
        fuelElements.stateSelect.value
            ? "Searching..."
            : "Searching every state. The first search after a quiet spell can take a few seconds."
    );

    try {
        const response = await adminFetch(`/admin/fuel/search?${params}`);
        const payload = await safeJson(response);

        if (response.status === 401) {
            setFuelSearchStatus("Invalid admin key.", "error");
            return;
        }

        if (response.status === 404) {
            setFuelSearchStatus("This backend doesn't have the fuel admin endpoints yet. Deploy the latest backend first.", "error");
            return;
        }

        if (!response.ok || !payload || !Array.isArray(payload.stations)) {
            setFuelSearchStatus(payload?.message || "Search failed.", "error");
            return;
        }

        fuelState.lastResult = payload;
        fillFuelSelect(payload.fuels, payload.fuel);
        renderFuelResults(payload);
    } catch {
        setFuelSearchStatus("Backend unavailable. Check the API URL and network connection.", "error");
    } finally {
        fuelState.searching = false;
        fuelElements.searchButton.disabled = false;
    }
}

function fillFuelSelect(fuels, selected) {
    const names = new Set(fuels || []);
    // Keep the chosen fuel listed even when this search had none of it.
    const current = fuelElements.fuelSelect.value;
    if (current) names.add(current);

    fuelElements.fuelSelect.replaceChildren(new Option("Any fuel", ""));
    for (const name of Array.from(names).sort()) {
        fuelElements.fuelSelect.append(new Option(name, name));
    }

    const match = Array.from(fuelElements.fuelSelect.options)
        .find((option) => option.value.toLowerCase() === String(selected || current || "").toLowerCase());
    fuelElements.fuelSelect.value = match ? match.value : "";
}

function renderFuelResults(payload) {
    const failed = payload.sources.filter((source) => !source.ok);
    fuelElements.sourceNotes.replaceChildren(
        ...failed.map((source) => {
            const note = document.createElement("p");
            note.textContent = `${source.state}: couldn't load prices (${source.error}). Results from ${source.state} are missing.`;
            return note;
        })
    );

    const searched = payload.sources.map((source) => source.state).join(", ");
    if (!payload.stations.length) {
        setFuelSearchStatus(`No stations match "${payload.query}"${payload.fuel ? ` selling ${payload.fuel}` : ""} in ${searched || "any state"}.`);
        fuelElements.results.replaceChildren();
        return;
    }

    setFuelSearchStatus(
        `${payload.totalMatches} station${payload.totalMatches === 1 ? "" : "s"} found in ${searched}` +
        (payload.truncated ? `. Showing the first ${payload.stations.length}; narrow the search to see the rest.` : ".") +
        (payload.fuel ? ` Sorted cheapest ${payload.fuel} first.` : ""),
        "success"
    );

    fuelElements.results.replaceChildren(
        ...payload.stations.map((station) => renderStation(station, payload.fuel))
    );
}

function renderStation(station, highlightedFuel) {
    const card = document.createElement("article");
    card.className = "stationCard";

    const heading = document.createElement("div");
    heading.className = "stationHeading";

    const title = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = station.name || "Unnamed station";

    const meta = document.createElement("div");
    meta.className = "stationMeta";
    meta.append(document.createTextNode(
        [station.brand, station.address, station.postcode && !String(station.address).includes(station.postcode) ? station.postcode : null]
            .filter(Boolean)
            .join(" · ")
    ));

    if (Number.isFinite(station.latitude) && Number.isFinite(station.longitude)) {
        const link = document.createElement("a");
        link.href = `https://www.google.com/maps/search/?api=1&query=${station.latitude},${station.longitude}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Map";
        meta.append(document.createTextNode(" · "), link);
    }

    title.append(name, meta);

    const badge = document.createElement("span");
    badge.className = "stateBadge";
    badge.textContent = station.state;
    heading.append(title, badge);

    const grid = document.createElement("div");
    grid.className = "fuelGrid";

    for (const fuel of station.fuels) {
        const cell = document.createElement("div");
        cell.className = "fuelPrice";
        if (highlightedFuel && fuel.fuelName.toLowerCase() === highlightedFuel.toLowerCase()) {
            cell.classList.add("highlight");
        }
        if (fuel.unavailable) {
            cell.classList.add("unavailable");
        }

        const label = document.createElement("span");
        label.className = "fuelName";
        label.textContent = fuel.fuelName;

        const value = document.createElement("span");
        value.className = "fuelValue";
        value.textContent = fuel.unavailable
            ? "Unavailable"
            : fuel.pricePerLiter == null
                ? "No price"
                : `${(fuel.pricePerLiter * 100).toFixed(1)}c/L`;

        cell.append(label, value);

        const ageText = fuel.unavailable && fuel.unavailableReason
            ? fuel.unavailableReason
            : fuel.updatedAt
                ? `Updated ${formatAge(fuel.updatedAt)}`
                : null;

        if (ageText) {
            const age = document.createElement("span");
            age.className = "fuelAge";
            const updated = parseFuelTime(fuel.updatedAt);
            if (updated && Date.now() - updated > OLD_PRICE_MS) {
                age.classList.add("old");
            }
            if (fuel.updatedAt) age.title = formatDate(new Date(updated || fuel.updatedAt).toISOString());
            age.textContent = ageText;
            cell.append(age);
        }

        grid.append(cell);
    }

    card.append(heading, grid);
    return card;
}

// ------------------------------------------------------------------- helpers

// Station timestamps come straight from each scheme: ISO with or without a
// zone, or NSW's "dd/MM/yyyy HH:mm:ss" Sydney time.
function parseFuelTime(value) {
    if (!value) return null;
    const text = String(value).trim();
    const nsw = text.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (nsw) {
        const [, day, month, year, hour = "00", minute = "00", second = "00"] = nsw;
        const parsed = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}+10:00`);
        return Number.isFinite(parsed) ? parsed : null;
    }
    const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text);
    const parsed = Date.parse(hasZone ? text : `${text}Z`);
    return Number.isFinite(parsed) ? parsed : null;
}

function formatAge(value) {
    const time = parseFuelTime(value);
    if (!time) return "unknown";
    const minutes = Math.round((Date.now() - time) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} h ago`;
    return `${Math.round(hours / 24)} days ago`;
}

function formatSeconds(seconds) {
    return seconds >= 90 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`;
}

function setFuelSearchStatus(message, type = "") {
    fuelElements.searchStatus.textContent = message;
    fuelElements.searchStatus.className = type ? `status ${type}` : "status";
}

function setFuelApiStatus(message, type = "") {
    fuelElements.apiStatus.textContent = message;
    fuelElements.apiStatus.className = type ? `status compactStatus ${type}` : "status compactStatus";
}

document.getElementById("disconnectButton").addEventListener("click", () => {
    fuelState.sources = [];
    fuelState.lastResult = null;
    fuelElements.results.replaceChildren();
    fuelElements.sourceNotes.replaceChildren();
    fuelElements.sourceList.replaceChildren();
    fuelElements.queryInput.value = "";
    setFuelSearchStatus("");
    setFuelApiStatus("");
});
