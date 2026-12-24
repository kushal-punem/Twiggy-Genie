# Twiggy Genie

Order food by chat, from our own web app or any MCP-capable assistant. The AI model suggests; code decides what is allowed.

> Status: in development. The project setup, database, core safety rules, accounts and the Commerce API (search, menus, cart, orders) are in place so far.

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

## Get a test token

Each call creates a fresh user with that profile. The token lasts 7 days.

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "..."}
```

Send it as `Authorization: Bearer <token>`. `allergens` and `budget` are optional, and the limit is 60 tokens a minute per IP address.

## Commerce API

Every call needs a token, or the session cookie set by logging in. The user always comes from the token.

| Endpoint | What it does |
|---|---|
| `GET /api/restaurants` | Search safe dishes in your city. Filters: `query`, `cuisine`, `diet`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `max_spice`, `exclude_allergens`, `sort` (`rating`, `price`, `eta`), `limit`, `offset` |
| `GET /api/restaurants/{id}/menu` | Full menu, with a verdict on each dish for you |
| `GET /api/cart` | Items, total, delivery time and warnings |
| `POST /api/cart/items` | `{"dish_id", "quantity", "mode", "replace_cart"}`. Mode `set` changes the quantity, and `set` 0 removes the dish |
| `POST /api/orders/preview` | Checks every rule and returns a `confirmation_id`, valid for 10 minutes |
| `POST /api/orders` | `{"confirmation_id"}`. Returns 201 with the order, or 200 with a question and a new id if a second confirmation is needed |
| `GET /api/orders` | Your orders, newest first (`limit`, `offset`) |
| `GET /api/orders/{id}` | Status, timeline and remaining time |
| `POST /api/orders/{id}/cancel` | Works until preparation starts |

Accounts use `POST /api/auth/signup`, `/api/auth/login` and `/api/auth/logout`, and `GET` or `PATCH /api/profile`.

Errors look like `{"error": {"code", "message", "next_step"}}`.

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
