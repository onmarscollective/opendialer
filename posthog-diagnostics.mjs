// Optional, narrowly scoped diagnostics: never send workspace or lead data.
export function createPosthogDiagnostics({ token, host = "https://us.i.posthog.com", send = fetch } = {}) {
  if (!/^phc_[A-Za-z0-9]+$/.test(token || "")) return () => {};
  if (!["https://us.i.posthog.com", "https://eu.i.posthog.com"].includes(host)) return () => {};
  let windowStart = 0;
  let count = 0;
  return (report) => {
    const now = Date.now();
    if (now - windowStart >= 60000) { windowStart = now; count = 0; }
    if (count++ >= 20) return;
    const payload = {
      api_key: token,
      event: "$exception",
      properties: {
        distinct_id: "open-dialer-server",
        $process_person_profile: false,
        $geoip_disable: true,
        $exception_list: [{ type: "WorkspaceTransferError", value: "Workspace state request failed", mechanism: { handled: true, synthetic: true }, stacktrace: { type: "raw", frames: [] } }],
        request_id: report.id,
        phase: report.phase,
        status: report.status,
        elapsed_ms: Math.round(report.elapsed),
        online: report.online === true,
      },
    };
    void send(`${host}/i/v0/e/`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(5000) }).then((response) => {
      if (!response.ok) console.warn(`[posthog] Diagnostic delivery returned HTTP ${response.status}`);
    }).catch(() => console.warn("[posthog] Diagnostic delivery failed"));
  };
}
