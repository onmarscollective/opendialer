// A hosted guide must not tell users to register a stale local callback.
export function gmailCallbackForGuide(callback: string, origin: string) {
  const loopback = (hostname: string) => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  try {
    if (!loopback(new URL(origin).hostname) && loopback(new URL(callback).hostname)) {
      return { address: `${origin}${new URL(callback).pathname}`, needsPublicAddress: true };
    }
  } catch { /* Keep the configured address if it cannot be compared. */ }
  return { address: callback, needsPublicAddress: false };
}
