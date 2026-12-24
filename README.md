# Twiggy Genie

Order food by chat, from our own web app or any MCP-capable assistant. The AI model suggests; code decides what is allowed.

> Status: in development. The project setup, database and core safety rules are in place so far.

- [ARCHITECTURE.md](ARCHITECTURE.md): design and trade-offs
- [PROJECT_RULES.md](PROJECT_RULES.md): requirements and safety rules

## Run locally

Needs Node.js 24 and Docker.

```bash
npm ci
cp .env.example .env.local
docker compose up -d --wait   # PostgreSQL on port 5434
npm run db:migrate
npm run db:seed              # 120 restaurants, 3,000 dishes; safe to run again
npm run dev
```

Open http://localhost:3000. `GET /api/health` reports whether the app and database are up.

After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new migration.

## Checks

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Tests need the Docker database running. They use their own `twiggy_test` database, rebuilt on every run, and never touch your development data.

CI runs all of these on every push, plus a secret scan of the full git history.
