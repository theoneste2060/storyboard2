// Legacy sync-settings panel: external server URL + user/token connect flow.
// Extracted from storyboard.js (600-line limit; see AGENTS.md) following the
// same initialize* pattern as the other board modules. The hosted keypad
// login is the primary path; this panel remains for self-hosted/legacy
// servers and shares the same /api/auth/login + /api/storyboard endpoints.

export function initializeSettings({ $, settings, apiBase, isMixedBlocked, safeJson, saveLocal, setStatus, syncNow, onLegacyConnect, isServedSamesite }) {
    function connect() {
        settings.server = $("serverUrl").value.trim();
        const base = apiBase();
        if (!base) {
            alert("Enter the Server URL first (e.g. http://192.168.0.100:8000) — or open this page from the server itself.");
            return;
        }
        if (isMixedBlocked(base)) {
            alert("Browsers block HTTPS apps from calling http:// servers. Enter a public HTTPS address for your TrackGuard server (e.g. a Cloudflare Tunnel URL), or open this board from your server/desktop app on home Wi-Fi.");
            setStatus("● Server URL must be HTTPS for this hosted app - not connected", true);
            return;
        }
        const email = $("userEmail").value.trim(), pass = $("userPass").value;
        setStatus("● Connecting…");
        const sameOrigin = isServedSamesite && base === location.origin;
        fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: sameOrigin ? "include" : "omit",
            body: JSON.stringify({ email: email, pass: pass, want_token: true }) })
            .then(function (r) { return safeJson(r, base); })
            .then(function (j) {
            if (!(j.data === 1 || j.data === 2 || j.data === 5)) {
                setStatus("● Login failed (code " + j.data + ") — check user/password", true);
                return;
            }
            if (j.api_token) {
                settings.token = j.api_token;
            }
            onLegacyConnect(email);
            saveLocal();
            refreshTokenInfo();
            setStatus("● Connected as " + email + " — syncing…");
            return syncNow();
        }).catch(function (e) { setStatus("● Cannot reach server at " + base + " (" + e.message + ")", true); });
    }
    function refreshTokenInfo() {
        $("tokenInfo").textContent = settings.token ? ("sync token: " + settings.token.slice(0, 8) + "… ✓") : "not connected";
    }
    $("connectBtn").addEventListener("click", connect);
    $("disconnectBtn").addEventListener("click", function () { settings.token = ""; saveLocal(); refreshTokenInfo(); setStatus("● Local only — disconnected"); });
    $("syncBtn").addEventListener("click", function () { settings.server = $("serverUrl").value.trim(); saveLocal(); syncNow().catch(function () { setStatus("Could not sync", true); }); });
    $("settingsBtn").addEventListener("click", function () { $("settingsPanel").classList.toggle("open"); });
    return { refreshTokenInfo };
}
