export const SITE = "https://twiggy-genie-seven-omega.vercel.app";
export const REPO = "https://github.com/kushal-punem/Twiggy-Genie";

/** What to type to add Twiggy to Claude Code. */
export const claudeCommand = (origin: string, token: string) =>
  `claude mcp add --transport http twiggy ${origin}/mcp --header "Authorization: Bearer ${token}"`;
