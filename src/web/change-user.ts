/**
 * Opens a page from scratch when someone logs in or out. Next.js keeps earlier pages alive in the
 * background, so a normal link could show the last user's chat to the next one.
 */
export function changeUser(path: "/" | "/chat" | "/login") {
  // Being sent to log in shouldn't leave a page behind that sends you there again on Back.
  if (path === "/login") window.location.replace(path);
  else window.location.assign(path);
}
