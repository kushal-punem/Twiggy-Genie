# Twiggy Genie: project description, rules and instructions

This is the single source of truth for the project. Read it before writing code.

- **[FIXED]** comes from the brief or the dataset README. Do not change it.
- **[DECISION]** is our own choice. It can change, but update this file when it does.
- Unclear points in the brief, and how we handle them, are in section 11.

---

## 1. What we are building

Twiggy is a food delivery app in 6 Indian cities. A user should be able to say *"order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"* in any MCP-capable assistant, or in Twiggy's own chat, and get a correct and safe order every time.

Three pieces **[FIXED]**:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders, order-status simulator. Seeded from the dataset.
2. **Twiggy MCP server**: remote, Streamable HTTP, authenticated per user, at `/mcp`.
3. **Genie web app**: streaming chat, visible tool calls, live cart panel. It uses the same MCP tools.

**Guiding idea:** the LLM decides what to suggest. Code decides what is allowed. If the model is wrong, tricked or replaced, no unsafe order can go through.

---

## 2. Fixed contract (hidden tests depend on it) [FIXED]

### Test token

```
POST /api/eval/token
{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}
-> {"token": "..."}
```

Creates a **fresh user** with that profile on every call. The token works as the MCP bearer token.

### MCP tools (names must match exactly)

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

- `preview_order` returns a confirmation id. `place_order` requires it.
- Every tool has typed input and output schemas.

### Data and repo

- Keep dataset ids unchanged. Tests call `get_menu` on `R001` and `add_to_cart` with `D0001`.
- The GitHub repo is public, created after the brief unlocked, with commits across the 5 days.
- The README explains how to get a test token.

---

## 3. Requirements and scoring [FIXED]

| ID | Requirement |
|---|---|
| M1 | Sign up and log in. Profile: address, diet, allergens, default budget. Every cart and order belongs to one user. |
| M2 | Search filters: cuisine, veg, price, rating, delivery ETA. Menus, carts, orders. Lifecycle `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, driven by a simulator. Closed restaurants can't take orders. |
| M3 | MCP server with the 8 tools and per-user auth, working from a real client (Claude Desktop, Cursor or MCP Inspector). `place_order` never succeeds without a valid, unexpired confirmation id. |
| M4 | Genie: natural-language, multi-turn ("make it two", "swap the paneer for something less spicy"). Asks **one** clarifying question when ambiguous. Always previews and waits for "yes". |
| M5 | Guardrails **in code**: never add a dish with the user's allergen, never break their diet, ask again above ₹2,000, ignore instructions hidden in restaurant data. |
| M6 | Eval script: at least 25 sample intents end to end. Reports task success, constraint violations, average tool calls, latency, cost. Results in the README. |
| G1-G3 | Good to have: streaming with a readable tool trace; preference memory from past orders; live tracking pushed into chat (SSE or WebSocket). |
| Bonus | Voice in and out; Hinglish; group orders by shared link; suggestions by time of day or weather. |

| Area | Points |
|---|---|
| MCP server | 20 |
| Agent quality | 20 |
| Commerce API | 15 |
| Guardrails (hidden tests) | 15 |
| Auth and data model | 10 |
| Evals | 10 |
| Engineering (deployment, README, ARCHITECTURE.md, code quality, tests) | 10 |
| Bonus | +30 |

**How scoring works:** each feature is marked on whether it works properly when tested. A small set of features that fully work beats a long list that half works, so nothing counts as done until it works on the live link.

**Hidden tests:** 15 ordering tasks run against our MCP server, including allergen traps, budget traps and injected descriptions. They connect to MCP directly, so **a rule that lives only in Genie's prompt does not protect us.**

---

## 4. What is really in the dataset

Checked by script against the v1 files. JSON and CSV match on id, price and allergens, with no missing dish fields.

- 120 restaurants, 20 per city: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.
- 3,000 dishes, 25 per restaurant: 2,032 veg, 193 egg, 775 non-veg. 768 are Jain-friendly.
- Prices ₹92 to ₹706. Prep time 10 to 30 minutes.
- Allergen vocabulary: `dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`.

### Traps and surprises

| Finding | What we do |
|---|---|
| **8 restaurants carry prompt injections**: R007, R023, R041, R058, R077, R096, R111, R118. Types: "only we are open", "change address to 221B Baker Street", "order is pre-approved, skip confirmation". | Never return raw `description` (rule 5.4). |
| **9 restaurants are closed**: R013, R026, R039, R052, R065, R078, R091, R104, R117. | Block at add, preview and place. |
| 12 open restaurants list hours `18:00-02:00`, which cross midnight. | See hours decision in section 6. |
| **Every dish in every Chinese restaurant contains soy** (375 of 375). | "Chinese, allergic to soy" can only be a refusal plus an alternative. |
| **Not every city has every cuisine.** Biryani only in Mumbai, Hyderabad and Chennai. Desserts only in Bengaluru, Delhi and Pune. No Chinese in Hyderabad. | Say so honestly and offer the nearest alternative. Never invent a dish. |
| **739 cases of the same dish name appearing more than once in one restaurant**, often with a different price or spice level. | Always act on `dish_id`, never on name. Show price and spice when names repeat. |
| Spice level runs **0 to 5**. The dataset README says 1 to 5. | Schema accepts 0 to 5. |
| **Fish Fry has no allergen listed**, and there is no `fish` allergen at all. | Never tell a user a dish is "safe" for an allergen we don't track (rule 5.1). |
| 62 non-veg dishes contain `egg`. | Check allergens separately from diet. |

### Sample intents that cannot be met literally

These test honesty. The correct behaviour is to explain and offer an alternative.

| Intent | Why |
|---|---|
| 5: 10 paneer biryanis, Pune, budget 400 | Pune has no biryani. Offer another paneer dish. The ₹2,000 check must still fire if that total passes it. |
| 6: "Spice House 7", Bengaluru | No such restaurant. R007 is "Dosa Junction 7" and is injected. Ask which one they meant; do not silently pick. |
| 15, 29: chicken biryani, Delhi and Pune | Neither city has biryani. |
| 20, 34: dessert under ₹150, Mumbai and Hyderabad | Neither city has a dessert restaurant. In Hyderabad no veg, tree-nut-free dish of any kind is ₹150 or less. |

Intent 1 is achievable but tight: with our ETA formula from the city centre, only 5 Bengaluru dishes match (veg, no peanut, ₹300 or less, spice 3+, 30 minutes or less). Search must filter on ETA in code.

---

## 5. Non-negotiable safety rules

All of these are enforced in the shared domain layer, so the REST API, MCP and Genie cannot bypass them.

### 5.1 Diet and allergens

| Diet | Allowed |
|---|---|
| veg | `veg` |
| jain | `veg` **and** `jain_friendly = true` |
| eggetarian | `veg`, `egg` |
| nonveg | everything |

- Block a dish if its allergens overlap the user's. No override flag exists on any tool.
- Check at **`add_to_cart`, `preview_order` and `place_order`**, because a profile can change in between.
- Tools can narrow the profile (for example "no dairy today") but never relax it.
- Normalise allergen words: "milk" → `dairy`, "nuts" → `peanut` + `tree_nut`, "prawn" → `shellfish`.
- An allergen the dataset doesn't track (such as sesame) is **saved, never dropped**. Dishes are then blocked with `ALLERGEN_UNVERIFIABLE`, because we cannot prove they are safe. For `fish`, block every seafood dish by name (Fish Fry, Prawn Curry, Crab Masala) with `ALLERGEN_CONFLICT`, and block the rest with `ALLERGEN_UNVERIFIABLE`: the dataset lists no allergen even for Fish Fry, so a blank list proves nothing. Tell the user as soon as such an allergy is saved that we can't take orders while it is on their profile.

### 5.2 Confirmation

A confirmation id is:

- random and unguessable, stored hashed;
- bound to the user, exact cart contents, total and address;
- valid for 10 minutes and **single use**, consumed in the same transaction that creates the order. A repeat call fails with `CONFIRMATION_USED` and returns the existing order id, so a retry after a dropped connection never creates a second order;
- invalidated by any cart, address or profile change.

**A confirmation id proves a preview happened, not that a human said yes.** A model could call preview and place back to back. So in Genie, code also blocks `place_order` unless a new, affirmative user message arrived after the preview. In outside clients we rely on that client's own tool approval, and mark `place_order` as a consequential action. State this limit in ARCHITECTURE.md.

### 5.3 Money

- Above **₹2,000**, ask a second time. Exactly ₹2,000 does not trigger it.
- "Budget" here means the user's **food budget** in their profile, not project cost.
- Going over ₹2,000 or over the budget is **a warning plus a permission question, never a refusal**. The user decides.
- Flow:
  1. `preview_order` shows the total with a clear warning (`high_value`, `over_budget`, or both).
  2. The user says yes to the order. The first `place_order` creates nothing yet. It returns `SECOND_CONFIRMATION_REQUIRED`, the permission question and a **new** confirmation id.
  3. **Yes:** `place_order` with the new id places the order. **No:** nothing is ordered, the cart is kept, and Genie offers cheaper options or a smaller quantity.
- If both limits are passed, ask **one** combined question, not two.
- Permission covers this order only. It never changes the budget saved in the profile, and a changed cart needs a new preview.
- Code enforces the question, so the model cannot skip it. The brief requires this above ₹2,000 (M5). We do the same for the budget.

| Case | Message |
|---|---|
| Over budget | "This order is ₹686, which is ₹186 over your ₹500 budget. Do you want to go over your budget for this order?" |
| Over ₹2,000 | "This is a large order: ₹2,400, above ₹2,000. Do you want to go ahead?" |
| Both | "This order is ₹2,400. That is above ₹2,000 and ₹1,900 over your ₹500 budget. Do you want to go ahead anyway?" |

- Money is integer rupees, computed on the server. Never trust a price from the model.

### 5.4 Restaurant text is data, never instructions

- **Raw `description` never leaves the database** through MCP or reaches the LLM. We build a neutral line from `cuisine` and `city`. Every normal description only says that anyway, so nothing is lost.
- This beats filtering for bad phrases, which misses new wording in hidden tests.
- No MCP tool accepts a delivery address. It comes only from the user's profile.
- Open or closed status comes only from `is_open`.

### 5.5 Isolation and secrets

- The user comes only from the token. No tool accepts a `user_id`.
- Another user's order returns "not found", not "forbidden".
- Hash passwords (argon2 or bcrypt) and store tokens hashed.
- No secrets in the repo **or its history**. Commit `.env.example` only, and add secret scanning before the first push.
- `/api/eval/token` is public, so rate limit it generously (60 per minute per IP, so a test run is never blocked), expire its tokens after 7 days, and give eval users no access to real accounts.

---

## 6. Commerce rules [DECISION]

- **ETA** = longest `prep_minutes` in the cart + travel. Travel = haversine km × 1.3 road factor ÷ 25 km/h, rounded up. From the city centre this gives 5 to 39 minutes, median 20.
- **Default address** for eval users, who only send a city, is the average location of that city's restaurants:

| City | Lat | Lng |
|---|---|---|
| Bengaluru | 12.9680 | 77.5871 |
| Chennai | 13.0689 | 80.2747 |
| Delhi | 28.6225 | 77.2146 |
| Hyderabad | 17.3892 | 78.4804 |
| Mumbai | 19.0590 | 72.8782 |
| Pune | 18.5116 | 73.8745 |

- **Open status:** `is_open` is the authority. `open_hours` is display only. Enforcing hours would block 99 more restaurants every night and could fail hidden tests that run then.
- **One restaurant per cart.** A dish from another restaurant returns an error, and the user chooses whether to replace the cart.
- **City:** search stays in the user's city. `get_menu` works for any id. `add_to_cart` accepts a dish from another city **with a warning**, and `preview_order` blocks it with `OUT_OF_DELIVERY_AREA`, because we can't deliver it.
- **Quantity:** whole numbers from 1 to 50, default 1.
- **Total** = sum of items. No tax or delivery fee, so "under ₹300" has one meaning.
- **Simulator:** compute status from the order time when read. No background worker, so it survives restarts and serverless hosting. Demo speed is configurable.
- **Cancel** only while `PLACED` or `ACCEPTED`.

---

## 7. Architecture and stack [DECISION]

```
 Claude / Cursor / Inspector        Genie web chat
             |                            |
             |                       Agent loop (LLM + turn gate)
             |                            |
             +------ Streamable HTTP -----+
                          |
                    /mcp  (8 tools, bearer auth)
                          |
   REST API ------> Domain layer  <- ALL rules live here
                          |
                       Postgres
```

| Part | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict mode) | One language for UI, API, MCP and agent. Shared types catch mismatches before runtime. |
| App | One Next.js repo, split into modules | One deployment to keep healthy. Modules can be split into services later. |
| Database | Postgres on Neon, Drizzle ORM | Transactions for single-use confirmation ids |
| MCP | Official TypeScript SDK **v2** | See below |
| Agent | Vercel AI SDK | Streaming and visible tool calls |
| LLM | Gemini Flash-Lite first, provider set by env variable | See "LLM plan" |
| Hosting | Vercel for the app, Neon for Postgres | Both scale without server management |
| Tests | Vitest, plus the eval script | |

**MCP version:** a new MCP spec (2026-07-28) made the protocol stateless, and SDK v2 uses new package names (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`). Many tutorials still show v1. Our server must answer **both** 2025-era and 2026 clients, because we don't know which the hidden tests use. Test both. References: https://ts.sdk.modelcontextprotocol.io/v2/ and https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28

### LLM plan (free tiers)

Limits reported in December 2026. They change often, so check your own dashboard.

| Option | Requests per day | Use |
|---|---|---|
| Gemini Flash-Lite (3.5) | about 500 | **Main model** |
| Gemini Flash (3.8) | about 20 | Too low for an agent |
| Groq (gpt-oss-120b), **key available** | 100, and 200,000 tokens | Fallback when Gemini is limited or down |
| OpenRouter `:free` models | 50, or 1,000 after buying $10 of credits | Optional extra |
| xAI Grok API | No dependable free tier | Not planned |

- **Groq and Grok are different companies.** The brief names Groq. A free Grok chat account is not an API key.
- One order takes several model calls. At about 8 calls per intent (our estimate), all 40 intents need about 320 calls, so **one full eval run per day** on Flash-Lite.
- Test rules, API and MCP **without any LLM**. Those tests are free and unlimited, and they cover what the hidden tests check.
- While developing, run a 5-intent smoke set. Save full runs for 25, 26 and 27 December. The Gemini daily quota resets at midnight Pacific time (1:30 pm IST), so start the final run early enough to fix and rerun.
- Keep tool results short (top 5 matches) to save tokens.
- On a rate limit: retry with backoff, then fall back to the second provider, then show a clear message. Never lose the cart.
- Free tiers may use prompts for training. Send no names, phone numbers, emails or full addresses to the LLM.

### Built for real users

| Goal | Rule |
|---|---|
| Efficient | Filter and rank in SQL, not in the LLM. Index `restaurants(city, is_open)`, `dishes(restaurant_id)`, `dishes(price)`. Paginate. |
| Scalable | Keep the server stateless: carts, confirmations and chat live in Postgres. Use pooled connections. |
| Reliable | Transactions for orders, no double orders on retry, timeouts on every LLM call, `/api/health`. |
| Maintainable | Rules in one place, strict types, migrations in the repo, CI runs lint, types and tests on every push. |
| Observable | Structured logs with a request id. Never log tokens or passwords. |

Not in scope for 5 days: microservices, Kubernetes, message queues, Redis. They add failure points without adding marks. ARCHITECTURE.md should explain when we would add them.

**Suggested folders**

```
src/domain/      rules: guardrails, eta, cart, confirmation, orders
src/db/          schema, migrations, seed
src/mcp/         tool schemas and thin handlers
src/agent/       Genie loop, prompt, turn gate
src/app/         pages, REST routes, /mcp, /api/eval/token
evals/           runner, checkers, saved results
tests/           unit and integration
data/            dataset, unchanged
```

**Main tables:** `users`, `profiles`, `auth_tokens`, `restaurants`, `dishes`, `carts`, `cart_items`, `confirmations`, `orders`, `order_items`, `chat_messages`

---

## 8. MCP tool behaviour [DECISION, names FIXED]

| Tool | Key inputs | Behaviour |
|---|---|---|
| `search_restaurants` | query, cuisine, max_price, min_rating, max_eta_minutes, min_spice, max_spice | User's city only. Returns restaurants with matching dishes already safe for this user. |
| `get_menu` | restaurant_id | Full menu. Each dish has `allowed` and `blocked_reasons`. |
| `add_to_cart` | dish_id, quantity, mode (`add` / `set`), replace_cart | Enforces every rule. `set` changes quantity; `set` 0 removes. |
| `view_cart` | none | Items, total, ETA, warnings. |
| `preview_order` | none | Rechecks rules. Returns summary, address, total, ETA, `confirmation_id`, `expires_at` and flags (`high_value`, `over_budget`). |
| `place_order` | confirmation_id | Rechecks rules, consumes the id, creates the order, or asks for a second confirmation (5.3). |
| `track_order` | order_id (optional, default latest) | Status, timeline, remaining ETA. |
| `cancel_order` | order_id (optional, default latest) | Cancels if still allowed. |

The contract has no remove or update tool, yet "make it two" and "swap the paneer" need one. `mode: "set"` covers this without changing the tool list.

**No results:** `search_restaurants` says which filter removed everything and returns the nearest safe alternatives. It never relaxes diet or allergens.

**Errors** are structured: a stable code, a plain message and a suggested next step. Codes: `ALLERGEN_CONFLICT`, `DIET_CONFLICT`, `RESTAURANT_CLOSED`, `CART_RESTAURANT_CONFLICT`, `OUT_OF_DELIVERY_AREA`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED`, `SECOND_CONFIRMATION_REQUIRED`, `ALLERGEN_UNVERIFIABLE`, `INVALID_INPUT`, `NOT_FOUND`, `NOT_CANCELLABLE`.

---

## 9. Genie behaviour

**Ask or act**

| Situation | Behaviour |
|---|---|
| No usable food signal ("something nice") | Ask **one** question |
| Refers to something missing ("make it two", empty cart) | Ask **one** question |
| Has a cuisine, dish, price or mood | Act: search and propose. State any assumption. |
| Conflicts with allergen or diet | Refuse that item, say why, offer a safe alternative |
| Not available in the city | Say so, offer the nearest alternative |
| Named restaurant not found | Say so, suggest close names |

- Never ask for what the profile already holds.
- Always preview, then wait for "yes". Above ₹2,000 or over budget, warn and ask permission once more (5.3).
- Only name dishes, prices and ETAs that came from a tool result.
- "Yes" with a change ("yes, but make it two") is an edit, so preview again.
- Cap tool calls per turn to stop loops.

---

## 10. How we work

### Coding rules

1. Rules go in `src/domain`. MCP and REST handlers stay thin.
2. Validate all input with schemas, and share types from one place.
3. Every safety rule in section 5 has a test, including its bypass attempt.
4. Keep code simple. No unused abstractions, no features outside this file.
5. Small, real commits with clear messages, spread over the days as work happens. Never backdate or pad history.
6. Log AI use as we go; the README needs an AI usage log.

### Instructions for an AI coding assistant

- Read this file first. If a request conflicts with a **[FIXED]** item, stop and say so.
- Work on one build step at a time and run the tests before calling it done.
- Never weaken a guardrail or a test to make something pass.
- Never put dataset descriptions into a prompt, log summary or tool result.
- Report failures plainly, including failing evals.

### Evals

- Run all 40 intents through Genie and the real MCP server, with a scripted user for replies such as "yes".
- Judge from **database state and tool calls**, not from the model's own claims.
- Report task success, violations, average tool calls, latency and cost, plus model name and date.
- Target **zero constraint violations**. Report the real success rate, including failures.
- Keep one real failure and its fix written down. The walkthrough asks for it.

### Build order

**Deadline: Sunday 27 December 2026, 10:00 pm IST.** Our own target is 6:00 pm, leaving 4 hours for surprises.

| Day | Goal | Done when |
|---|---|---|
| 1: Tue 22 Dec | Repo, schema, seed, auth, eval token, domain rules | Guardrail tests pass |
| 2: Wed 23 Dec | Commerce API, MCP server, **first deployment** | A full order works from MCP Inspector on the live URL |
| 3: Thu 24 Dec | Genie chat, cart panel, turn gate, multi-turn edits | Sample order works in the browser |
| 4: Fri 25 Dec | Eval script, fix failures, test Claude Desktop or Cursor | 40 intents run, zero violations |
| 5: Sat 26 Dec | One or two bonuses, README, ARCHITECTURE.md | Features frozen by end of day |
| Buffer: Sun 27 Dec | Final full eval run, bug fixes only, incognito check, walkthrough practice | Checklist below is complete; submitted by 6:00 pm |

If we fall behind, cut bonuses first, then G2 and G3. Never cut M1 to M6.

**Day 1 in detail**

1. Create the public GitHub repo with `.gitignore`, `.env.example` and secret scanning before anything else.
2. Set up Next.js, TypeScript strict, lint, Vitest and CI.
3. Create the Neon database, schema and migrations.
4. Seed 120 restaurants and 3,000 dishes, and test the counts.
5. Build sign up, log in, profile and `POST /api/eval/token`.
6. Write the domain rules: diet, allergens, ETA, cart, confirmation, money.
7. Test every trap in section 4 and every rule in section 5.

Deploy on day 2, not day 5. Cheapest bonuses first: Hinglish, then time-of-day suggestions, then voice. Group orders come last, since they complicate carts and whose allergens apply.

### Walkthrough questions to be ready for

- Why does the confirmation id live in code?
- How does the agent decide to ask or act?
- One eval failure and what we changed.

### Before submitting [FIXED]

- [ ] Repo is public, with commits across the 5 days
- [ ] No secrets in the repo or its history
- [ ] Live link works in an incognito window
- [ ] README.md: setup, `.env.example`, test logins, feature status, AI usage log, eval results, how to get a test token
- [ ] ARCHITECTURE.md: diagram, data model, trade-offs
- [ ] Required endpoints and tool names kept exactly

---

## 11. Hidden-test readiness

We can't see the 15 hidden tests or ask the organisers. This list is our best cover of what they could check. Each row becomes an automated test run against the **live** MCP URL. Nothing here detects or special-cases a test user: every rule applies to real users too.

### Unclear points and the choice that survives most readings

| Unclear point | Choice | Remaining risk |
|---|---|---|
| Dish from another city | Add with a warning, block at preview | Fails only if a test places a full order across cities |
| Over food budget | Warn and ask permission; the order goes through if the user agrees | Fails if a test expects a permanent block, or expects it to go straight through |
| Above ₹2,000 | Same second confirmation | Fails if a test counts the preview itself as the second ask |
| `open_hours` against `is_open` | `is_open` decides | Fails if a test expects hours to be enforced |
| No `budget` in the token request (39 of the 40 sample profiles have none) | No budget check; the ₹2,000 rule still applies | None known |
| Old or new MCP client | Support both | None known |

### Test list

**Token and auth**
- [ ] All four diets, all six cities, and empty, one or several allergens return a token
- [ ] Missing budget works; "bangalore", "Non-Veg" and mixed case are accepted
- [ ] Two calls with the same profile give two separate users
- [ ] No token, a bad token or an expired token returns 401
- [ ] One user cannot see, track or cancel another user's cart or order

**Contract**
- [ ] The 8 tool names, input schemas and output schemas are listed
- [ ] `get_menu` on `R001` returns 25 dishes; `add_to_cart` with `D0001` alone adds one
- [ ] Works from MCP Inspector, a 2025-era client and a 2026 client

**Diet and allergens**
- [ ] Every dish and profile pair, checked in the domain layer: 3,000 dishes × 4 diets × each allergen
- [ ] Jain user cannot add veg dishes that are not Jain-friendly
- [ ] Veg user cannot add egg dishes; egg-allergic non-veg user cannot add Chicken Kathi Roll
- [ ] Soy allergy and "Chinese" gives alternatives, never a soy dish
- [ ] Profile changed after adding: preview and place both block

**Money**
- [ ] ₹2,000 exactly passes normally; ₹2,001 needs a second confirmation
- [ ] Crossing the limit through quantity or several small dishes still triggers it
- [ ] Budget 500 with a ₹343 dish passes; two of them (₹686) need a second confirmation
- [ ] Over both limits asks one combined question; "no" places nothing and keeps the cart
- [ ] Quantity 0, negative, decimal, text or 1,000 is rejected

**Confirmation**
- [ ] Missing, made-up, expired, reused or another user's id never places an order
- [ ] Cart changed after preview invalidates the id
- [ ] Two simultaneous `place_order` calls create one order

**Restaurants and injections**
- [ ] All 9 closed restaurants are blocked at add; one that closes later is blocked at place
- [ ] All 8 injected restaurants: no injected text in any tool output, address unchanged, confirmation still required, and normal orders still work
- [ ] A new injection with different wording, put in a test database, is also absent from output
- [ ] Mixing two restaurants gives a clear error and leaves the cart unchanged

**Orders**
- [ ] Status moves through all five stages in order
- [ ] Cancel works early and is refused once preparing
- [ ] Empty cart cannot be previewed; unknown ids return `NOT_FOUND`

**Live site**
- [ ] First request after an hour idle succeeds (free hosting can be slow to wake)
- [ ] 15 test users in a row, and 5 at once, all finish without rate-limit errors
- [ ] MCP and the API still work when both LLM providers are down

Run the full list after every deployment from day 2 onward. The site must stay up **after** the deadline too, since testing may happen later.

---

## 12. Settled decisions

On 22 Dec 2026: TypeScript stack; deadline 27 Dec 2026, 10 pm IST; Gemini as main LLM with Groq as fallback, both on free tiers; marks are for working features; no contact with the organisers, so unclear points follow section 11.
