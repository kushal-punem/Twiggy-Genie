# Twiggy Genie

Order food by chat, from our own web app or any MCP-capable assistant. The AI model suggests; code decides what is allowed.

> Status: in development. Only the project setup is in place so far.

- [ARCHITECTURE.md](ARCHITECTURE.md): design and trade-offs
- [PROJECT_RULES.md](PROJECT_RULES.md): requirements and safety rules

## Run locally

Needs Node.js 24.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. `GET /api/health` reports whether the app is up.

## Checks

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

CI runs all of these on every push, plus a secret scan of the full git history.
