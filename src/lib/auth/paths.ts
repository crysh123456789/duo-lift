/** Screens that render outside the gym shell and without a session redirect. */

const GUEST_AUTH_PATHS = new Set(["/login", "/signup", "/forgot"]);

export function isAuthScreen(pathname: string): boolean {
  return GUEST_AUTH_PATHS.has(pathname) || pathname === "/reset";
}

/**
 * Signed-in people bounce home from these screens.
 * `/reset` stays open: the recovery code becomes a session before the new password is saved.
 */
export function isGuestOnlyAuthScreen(pathname: string): boolean {
  return GUEST_AUTH_PATHS.has(pathname);
}

/**
 * Post-login redirect target from the `from` query param. Only internal
 * paths pass: an absolute or protocol-relative URL would turn a real
 * login into a phishing hop, so anything else falls back home.
 */
export function safeInternalPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  return value;
}
