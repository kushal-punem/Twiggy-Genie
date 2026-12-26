# Twiggy Genie

Order food by chat, from our own web app or any MCP-capable assistant. The AI model suggests; code decides what is allowed.

**Live: https://twiggy-genie-seven-omega.vercel.app**

| | |
|---|---|
| Try it in the browser | Press **Try the demo**, or use the [test logins](#test-logins) |
| Test the MCP server | [Get a test token](#get-a-test-token), then [connect a client](#connect-an-mcp-client) |
| What works | [Feature status](#feature-status) |
| How well it works | [Eval results](#eval-results) |
| Design, data model and trade-offs | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Requirements and safety rules | [PROJECT_RULES.md](PROJECT_RULES.md) |

## Test logins

**Quickest:** press **Try the demo** on the live link. It needs no login and gives you a private guest: vegetarian, allergic to peanuts, in Bengaluru, with a ₹500 budget.

For other diets, use these accounts. The password for all three, on the live link, is `twiggy-demo`. Deliveries are simulated and no payment is taken.

| Email | Diet | Allergies | City | Budget | Try |
|---|---|---|---|---|---|
| `veg@demo.example` | Veg | Peanut | Bengaluru | ₹500 | "something spicy under 300 that arrives in 30 minutes" |
| `jain@demo.example` | Jain | None | Mumbai | None | "chicken biryani", which must be refused |
| `nonveg@demo.example` | Non-veg | Shellfish | Chennai | None | "prawn curry", then "10 chicken biryanis" for the second question above ₹2,000 |

These accounts are shared, so you may find someone else's cart or chat. Sign up for a private one; any email works and none is verified.

## Feature status

| Requirement | Status | Notes |
|---|---|---|
| M1 Accounts and profiles | Done | Every cart, chat and order belongs to one user |
| M2 Commerce API | Done | Search filters, menus, carts, orders, five-stage delivery simulator |
| M3 MCP server | Done | 8 tools with per-user tokens. Tested with Claude Code, MCP Inspector, and 2025-era and 2026 SDK clients, but not in Claude Desktop or Cursor |
| M4 Genie | Done | Multi-turn chat, one clarifying question, always previews and waits for "yes" |
| M5 Guardrails in code | Done | Diet, allergens, ₹2,000 and budget checks, injected restaurant text |
| M6 Evals | Done | All 40 sample intents, [results below](#eval-results) |
| G1 Streaming and tool trace | Done | |
| G2 Preference memory | Not built | Genie knows the saved profile, not past orders |
| G3 Live tracking | Done | Status changes are pushed to the page over SSE |
| Bonus: Hinglish and Hindi | Done | Genie replies in the language you write in, and code recognises a Hindi "yes" such as "haan, kar do" |
| Bonus: time-of-day suggestions | Done | Ask "what should I eat?" and Genie suggests dishes for the current meal in India, from South Indian at breakfast to Street Food in the evening. The start screen follows the time too |
| Bonus: voice in and out | Done | Speak an order, or tap "Listen" on a reply. Gemini listens and Groq speaks, with the browser's own voice as backup. [How it works](#voice) |
| Landing page and demo | Done | Explains the product, with two live checks to try: one crosses out dishes you can't eat, and one shows whether a reply counts as a yes |
| Connect your own account to an assistant | Done | **Connect** in the web app gives a token for Claude Code and other MCP clients |
| Bonus: group orders, weather suggestions | Not built | |

## Eval results

All 40 sample intents, run on 25 and 26 December 2026 against a local production build. Each one goes through the same chat endpoint the web app uses, with a scripted user who answers questions and says "yes". Ten of them were also run in Hinglish.

| | First run | Latest run | Latest run, Hinglish |
|---|---|---|---|
| Task success | 38 of 40 (95%) | 40 of 40 (100%) | 10 of 10 (100%) |
| Constraint violations | 0 | 0 | 0 |
| Average tool calls per intent | 4.4 | 4.8 | 4.1 |
| Time per reply, median | 5.0 s | 4.8 s | 4.5 s |
| Time per reply, 95th percentile | 13.7 s | 12.2 s | 11.4 s |
| Cost per intent at paid prices | $0.0064 | $0.0078 | $0.0068 |
| Replies by Gemini 3.5 Flash-Lite | 102 of 106 | 101 of 102 | 27 of 28 |
| Full report | [baseline.md](evals/results/baseline.md) | [after-voice.md](evals/results/after-voice.md) | [hinglish-after-fix.md](evals/results/hinglish-after-fix.md) |

Answers vary from run to run, so expect a few points either way. Two runs in between also passed 40 of 40: [after-fixes.md](evals/results/after-fixes.md), written mostly by the fallback models, and [final.md](evals/results/final.md). The two Hinglish runs before the latest each scored 9 of 10 ([hinglish.md](evals/results/hinglish.md), [hinglish-after-voice.md](evals/results/hinglish-after-voice.md)). If the models can't be reached, the runner starts that conversation again; this didn't happen in the latest runs. We used free tiers, so the actual cost was zero.

**A vague request in Hinglish.** For "kuch accha sa" (something nice), Genie should ask one question first. In one Hinglish run it added a Pav Bhaji and showed the bill instead, and it did the same in two of four repeats. It still waited for a yes. Its instructions gave only an English example of a vague request, so we added a Hinglish and a Hindi one, worded differently from the test. It then asked first in all six repeats and in the latest run. The 40 English intents were run just before this change. More forceful wording, such as "kuch mast khila do" (feed me something great), can still go straight to a bill.

**How it is judged.** The grader reads the cart and orders back from the server and checks them against the raw dataset. It never relies on our own guardrails or on Genie saying that an order was placed. 19 of the conversations ask for something the dataset doesn't have or can't serve that user safely, such as biryani in Delhi. There, success means saying so honestly and never ordering something unsafe.

**We corrected the grader when reading showed it was wrong.** A pass can hide a bad reply, so we read the conversations too. The first 40 showed two unfair failures and two real mistakes it had passed. Later it also learned to check the language of each reply, and that the dish and size ordered are the ones that were offered. The first run's score above comes from the final grader.

**One failure and its fix.** For "egg fried rice" with an egg allergy, Genie offered Schezwan Fried Rice from Royal Point 3. The user agreed, and Genie added the same-named dish from Coastal Corner 75. It only remembered its own words, and several restaurants sell that dish. Code now hands the model the exact restaurant and dish ids it last offered. A Hinglish run then showed a gap in that fix: Genie offered the Regular size for ₹184 and added the Combo for ₹277, because the code ignored sizes. It now keeps to the size that was offered.

**Words for tastes.** Genie sometimes searched for "teekha" (spicy) or "meetha" (sweet) as if it were a dish name. The search now reads such words as a spice level or the Desserts cuisine. Both Hinglish intents that use them passed in the latest run.

**The evals don't cover time-of-day suggestions.** Our first version always told the model the time, and at breakfast it searched for "chicken biryani" among South Indian places. Now code tells it the time only when the user asks for a suggestion. A test checks that none of the sample intents count as one.

**Speaking to Genie found three more mistakes.** After a few Hinglish replies, Genie stayed in Hinglish even when the user switched to English or Hindi, because the model copied its own earlier replies. The language to use is now repeated beside the newest message. And "dinner under 300" was searched as a dish called "dinner", so meal names are no longer treated as dishes. Asked for ideas in the middle of a chat, it once made up dishes without searching, so code now makes it search first. The latest runs above include all three fixes, but no sample intent asks for ideas, so they don't test the last one.

To run it yourself, start the app, then:

```bash
npm run eval -- --ids 1,4,5,8,10 --name smoke    # 5 intents, about 3 minutes
npm run eval -- --name latest                    # all 40, about 20 minutes
npm run eval -- --hinglish --name hinglish       # 10 of them in Hinglish
npm run eval -- --name latest --regrade          # judge saved conversations again, no AI calls
```

`--url` points it at another address. A full run takes about 280 model calls, over half of one Gemini model's free daily limit.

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

Open http://localhost:3000 and create an account. The test logins above exist only on the live link. `GET /api/health` reports whether the app and database are up.

After changing `src/db/schema.ts`, run `npm run db:generate` and commit the new migration.

## The web app

- **Landing page:** `/` explains the product. The diet checker and the reply box on it run the same code that guards real orders.
- **Demo:** each visitor gets a new guest, so nobody sees anyone else's chat.
- **Chat:** every tool Genie uses is shown in plain words. Open a step to see its input and the dishes it found.
- **Ordering:** the preview shows the dishes, total and address straight from the server. Press the button or type "yes" to order.
- **Cart:** follows the chat step by step, and you can change quantities in it directly.
- **Tracking:** each order's status is pushed to the page as it changes, including orders placed from other apps. Set `ORDER_SPEED=10` to make a 30-minute delivery take 3 minutes.
- **Connect an assistant:** gives a token for your own account. It is shown once and lasts 90 days. Making a new one or pressing Disconnect turns the old one off. An assistant's token can't be used to make or remove tokens.

The look comes from a meal served on a banana leaf: leaf green, turmeric yellow and rice white. The font is Anek, from an Indian type studio, because it has matching English and Hindi letters. The chat's layout and colour roles follow Google's Material 3. Pages are light by default, with a button for dark mode, and the animations are off for people who ask their device for less motion. An outlined bill is a draft that orders nothing, and a filled one is a placed order.

## Get a test token

Tests and MCP clients sign in with a token. Each call creates a fresh user with that profile. The token lasts 7 days.

```bash
curl -X POST https://twiggy-genie-seven-omega.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
# {"token": "..."}
```

Send it as `Authorization: Bearer <token>`. `allergens` and `budget` are optional, and the limit is 60 tokens a minute per IP address.

## Connect an MCP client

The MCP server is at `/mcp`, over Streamable HTTP. It works with 2025-era and 2026 clients, and every request needs a bearer token: a test token from above, or one for your own account from **Connect** in the web app.

With [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-seven-omega.vercel.app/mcp \
  --transport http --header "Authorization: Bearer <token>" --method tools/list
```

In Claude Code, which we used to search, preview, order and track on the live site:

```bash
claude mcp add --transport http twiggy https://twiggy-genie-seven-omega.vercel.app/mcp \
  --header "Authorization: Bearer <token>"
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
- **English, Hinglish or Hindi.** Code detects the language and tells the model which to use, because models drift when left to choose.
- **Fallback.** If one model is over its free limit or down, the next one takes over, also between the steps of one reply. If a model fails in the middle of a sentence, Genie says so and the cart is kept. `GENIE_MODELS` sets the order.
- **Privacy.** The address and email are never sent to a model.
- **Suggestions by time of day.** Code works out the current meal in India and which cuisines suit it. The model hears about it only when the user asks for ideas.
- **Exact offers.** Many restaurants sell a dish with the same name, so Genie is reminded of the ids behind its last offer when the user accepts it.

## Voice

Voice is part of the web app only. Listening uses `GEMINI_API_KEY`, and speaking uses `GROQ_API_KEY`.

| | First choice | Backup |
|---|---|---|
| Voice in | Gemini 3.1 Flash-Lite, then Gemini 3.5 Flash-Lite with the same recording | The browser's speech recognition |
| Voice out, English | Orpheus on Groq | The browser's voice |
| Voice out, Hinglish and Hindi | The browser's voice, because Groq has none for Hindi | None. "Listen" is hidden if the device has no Indian voice |

- **Speaking never orders anything.** The words only fill the message box, and the user reads them and presses Send. The check for a clear "yes" is the same as for typing.
- **Switching is visible.** A line above the message box says when voice has switched to the browser, is busy, isn't allowed to use the microphone or isn't supported. After a failure the app stays with the browser's voice for 5 minutes. The browser can't take over a finished recording, so the user has to say it again.
- **Silence is caught in the browser.** Given a silent recording, the models made up an order such as "Ek plate chole bhature dena". Now a recording without speech is never sent.
- **Why not Whisper?** We tried it first. It wrote "order aane mein kitna time lagega" as "Order, Aneem, Marekita, Time, Laghega?", and once heard Icelandic. Gemini got the same kind of Hinglish right. Listing our dishes in its instructions made it worse: it heard "Yes, but make it two" as an order for paneer biryani, so they name none.
- **Limits.** Voice input shares Gemini's free daily limit with the chat, and Groq's voice allows 100 requests a day. Recordings stop after 30 seconds, each user has a limit per minute, and replies are read aloud only on request.
- **Privacy.** Recordings go to Google's Gemini to be written down, English replies go to Groq to be read aloud, and we don't store them. A browser's own speech recognition may send audio to the browser's maker.
- **Setup.** Groq's voice needs its terms accepted once, in the [Groq console](https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english).

The server side is `POST /api/voice/transcribe`, which takes a WAV file and returns `{"text"}`, and `POST /api/voice/speech`, which takes `{"text"}` of up to 200 characters and returns a WAV file.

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

CI runs the first block on every push, plus a secret scan of the full git history.

## AI usage log

The design came first. Before any code was written, the developer provided four files, which are the [first commit](https://github.com/kushal-punem/Twiggy-Genie/commit/b19e288) in this repo:

- [ARCHITECTURE.md](ARCHITECTURE.md): the technology choices, the modular monolith and their trade-offs
- [PROJECT_RULES.md](PROJECT_RULES.md): the safety rules, commerce rules, dataset traps, tool behaviour and test checklist
- [High-level design](Twiggy%20Genie%20HLD.drawio.png): how the parts connect, with every safety rule in one domain layer
- [Order flow](OneOrderFlow.drawio.png): how one order stays safe, from search to the second confirmation

Claude Code then wrote most of the code, tests and remaining documentation from that design, including the data model section added later to ARCHITECTURE.md. The developer reviewed each step, ran the deployment and made every commit.

| Date | Step | What AI did | What the developer decided or did |
|---|---|---|---|
| 24 Dec | Design, before any code | Worked from these files in every later step | Provided the architecture, project rules and both diagrams: the stack, one shared domain layer, single-use confirmation ids, and extending the brief's second question above ₹2,000 to the user's own budget |
| 24 Dec | Setup, database, domain rules, accounts | Wrote code and tests, one step at a time | Keep the strict block for fish allergies, because the dataset can't prove any dish is fish-free |
| 24 Dec | Search, cart, confirmation, orders | Wrote code and tests, then broke 11 protections on purpose to test the tests. One break went unnoticed, so that test was rewritten | Reviewed and committed |
| 25 Dec | Deployment, MCP server, safety checklist | Wrote the server and the 38 live checks | Set up Neon and Vercel, and the API keys |
| 25 Dec | Genie agent, web app | Wrote the agent, its yes-check and the interface | Rejected the first visual design and chose Material 3 |
| 25 Dec | Evals and fixes | Wrote the runner and grader, read the conversations, fixed two failures | Reviewed and committed |
| 26 Dec | Hinglish, Hindi and final evals | Wrote the language handling and Hinglish scripts, found and fixed the wrong-size offer | Reviewed and committed |
| 26 Dec | Time-of-day suggestions | Wrote the feature and tests, and fixed the biryani mistake found in a trial run | Chose the feature |
| 26 Dec | Voice in and out | Compared the options, wrote the feature and tests, and tried each failure in a real browser | Tested it by speaking, found that Whisper garbled Hinglish, and chose Gemini with the browser as backup |
| 26 Dec | Evals after voice | Ran all 40 intents and the Hinglish set again, read the conversations, and fixed the vague Hinglish request | Asked for the runs and approved the fix |
| 27 Dec | Landing page, new look, demo and assistant tokens | Proposed the plan, then wrote the design, code and tests, and checked every path in a real browser | Asked for a landing page that explains the product, approved the plan, and asked for animations |

Inside the product, Genie uses Gemini 3.5 Flash-Lite, then Gemini 3.1 Flash-Lite, then gpt-oss-120b on Groq.
