# Twiggy Genie

Order food by chat, from our own web app or any MCP-capable assistant. The AI model suggests; code decides what is allowed.

> Status: in development. The project setup, database, core safety rules, accounts, the Commerce API, the MCP server, the Genie agent and the web app are in place so far. The evals come next.
>
> Live: https://twiggy-genie-seven-omega.vercel.app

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

Open http://localhost:3000 and create an account. `GET /api/health` reports whether the app and database are up.

After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new migration.

## The web app

- **Chat:** every tool Genie uses is shown in plain words. Open a step to see its input and the dishes it found.
- **Ordering:** the preview shows the dishes, total and address straight from the server. Press the button or type "yes" to order.
- **Cart:** follows the chat step by step, and you can change quantities in it directly.
- **Tracking:** each order's status is pushed to the page as it changes, including orders placed from other apps. Set `ORDER_SPEED=10` to make a 30-minute delivery take 3 minutes.

The design uses the colours, type and shapes of Google's Material 3 Design Kit for Figma, and its layout follows the kit's messaging example. An outlined bill is a draft that orders nothing, and a filled one is a placed order.

## Get a test token

Each call creates a fresh user with that profile. The token lasts 7 days.

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "..."}
```

Send it as `Authorization: Bearer <token>`. `allergens` and `budget` are optional, and the limit is 60 tokens a minute per IP address.

## Connect an MCP client

The MCP server is at `/mcp`, over Streamable HTTP. It works with 2025-era and 2026 clients, and every request needs a bearer token, such as a test token from above.

With [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-seven-omega.vercel.app/mcp \
  --transport http --header "Authorization: Bearer <token>" --method tools/list
```

In Cursor and other clients that take a JSON config:

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-seven-omega.vercel.app/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds dishes that fit your diet, allergies and filters |
| `get_menu` | A restaurant's full menu, with a verdict on each dish |
| `add_to_cart` | Adds a dish, changes its quantity or removes it |
| `view_cart` | Dishes, total, delivery time and warnings |
| `preview_order` | Checks every rule and returns a `confirmation_id`. Orders nothing |
| `place_order` | Needs that id. Above ₹2,000 or your budget, it asks a second time |
| `track_order` | Status, timeline and remaining time |
| `cancel_order` | Works until preparation starts |

A refused call returns `isError: true` with `{"error": {"code", "message", "next_step"}}`.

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
| `GET /api/orders/events` | Your 10 latest orders as server-sent events, on every change, until none is on its way |
| `GET /api/orders/{id}` | Status, timeline and remaining time |
| `POST /api/orders/{id}/cancel` | Works until preparation starts |

Accounts use `POST /api/auth/signup`, `/api/auth/login` and `/api/auth/logout`, and `GET` or `PATCH /api/profile`.

Errors look like `{"error": {"code", "message", "next_step"}}`.

## Genie, the chat agent

Genie is a client of the same MCP tools. It needs `GEMINI_API_KEY`, `GROQ_API_KEY` or both in `.env.local`; everything else works without them.

| Endpoint | What it does |
|---|---|
| `POST /api/chat` | `{"message"}`. Streams the reply and its tool calls as server-sent events |
| `GET /api/chat` | The conversation so far |
| `DELETE /api/chat` | Starts a new conversation. The cart is kept |

- **Only a person can say yes.** Code, not the model, checks that the user's latest message is a clear yes to a preview they were just shown. The model never sees the confirmation id.
- **Fallback.** If one model is over its free limit or down, the next one takes over, even halfway through a reply. `GENIE_MODELS` sets the order.
- **Privacy.** The address and email are never sent to a model.

## Checks

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

To run the safety checklist against the deployed site, which takes under a minute and needs no local database:

```bash
npm run test:live                                      # the live link above
LIVE_URL=http://localhost:3000 npm run test:live       # or any other address
```

It creates 52 test users. The site allows 60 a minute, so wait a minute between runs.

Tests need the Docker database running. They use their own `twiggy_test` database, rebuilt on every run, and never touch your development data.

CI runs all of these on every push, plus a secret scan of the full git history.
