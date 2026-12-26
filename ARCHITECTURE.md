# Twiggy Genie: Architecture

Twiggy Genie lets a user order food by chat, either in our own web app (Genie) or from any MCP-capable assistant such as Claude or Cursor.

**Main idea:** the AI model suggests, and code decides what is allowed. Every safety rule lives in one domain layer that no entry point can bypass.

> Status: built and live, 27 December 2026. See the [README](README.md) for setup, feature status and eval results.

## 1. High-level design

```mermaid
flowchart TB
    customer["Customer<br/>web browser"]
    assistants["AI assistants<br/>Claude, Cursor, Inspector"]
    gemini["Gemini Flash-Lite<br/>main LLM, speech to text"]
    groq["Groq<br/>fallback LLM, English voice"]
    github["GitHub<br/>CI: lint, types, tests"]
    dataset["Twiggy dataset<br/>120 restaurants, 3,000 dishes"]

    subgraph app["One Next.js app, TypeScript, hosted on Vercel"]
        web["Genie web app<br/>React: chat, cart, tracking"]
        agent["Genie agent<br/>Vercel AI SDK, waits for yes"]
        voice["Voice API<br/>speech to text and back"]
        rest["Commerce API<br/>REST: login, profile, orders"]
        mcp["MCP server at /mcp<br/>MCP TypeScript SDK v2, 8 tools"]
        auth["Auth and input checks<br/>session or bearer token, Zod"]

        subgraph domain["Domain layer: every safety rule lives here"]
            guard["Guardrails<br/>diet, allergens, budget"]
            search["Search and ETA<br/>filters, distance, open status"]
            cart["Cart and confirmation<br/>single-use id, 10 minutes"]
            orders["Orders<br/>lifecycle simulator, cancel"]
        end
    end

    db[("PostgreSQL on Neon<br/>users, menus, carts,<br/>confirmations, orders")]

    customer -->|HTTPS| web
    web -->|"chat (SSE)"| agent
    web -->|REST| rest
    web -->|"audio or text"| voice
    agent -->|same MCP tools| mcp
    agent --> gemini
    agent -.->|fallback| groq
    voice --> gemini
    voice --> groq
    assistants -->|HTTP + token| mcp
    rest --> auth
    mcp --> auth
    auth --> domain
    domain -->|Drizzle ORM| db
    dataset -.->|seed once| db
    github -.->|deploy| app
```

Solid lines are live requests. Dashed lines are fallback, setup or deployment.

## 2. How one order stays safe

```mermaid
flowchart TD
    start(["User asks for food"]) --> find["Search dishes<br/>safe for this user"]
    find --> check{"Diet and allergens fine,<br/>restaurant open?"}
    check -->|No| refuse["Refuse and offer<br/>an alternative"]
    check -->|Yes| preview["Preview order<br/>creates confirmation id"]
    preview --> yes{"User says yes?"}
    yes -->|No| kept(["Cart kept, no order"])
    yes -->|Yes| over{"Over ₹2,000<br/>or over budget?"}
    over -->|Yes| agree{"User agrees<br/>to go over?"}
    agree -->|No| cheaper(["Cart kept,<br/>offer cheaper options"])
    agree -->|Yes| newid["Use new id<br/>second confirmation"]
    newid --> valid{"Id valid and<br/>rules still pass?"}
    over -->|No| valid
    valid -->|No| rejected["Rejected,<br/>preview again"]
    valid -->|Yes| placed(["Order placed,<br/>id can't be reused"])
```

**Why the confirmation id lives in code:** a prompt can be ignored or tricked, but the server refuses any order without a valid id. The id is tied to the user, exact cart, total and address.

**Its limit:** an id proves that a preview happened, not that a person said yes. Genie therefore also checks in code that a new "yes" arrived after the preview. Outside assistants rely on their own tool-approval step, and `place_order` is marked as a consequential action so they know to ask.

**What the model never gets:** the raw restaurant description, which can carry hidden instructions, the user's address or email, and the confirmation id. No tool accepts an address or a user id, so a tricked model has nothing to pass on.

## 3. How voice fits in

Voice is a layer on top of typing, in the web app only. It turns speech into text for the message box, and replies into sound. It has no access to the cart or orders.

```mermaid
flowchart TD
    tap(["User taps the microphone"]) --> record["Browser records<br/>up to 30 seconds"]
    record --> spoke{"Did anyone speak?"}
    spoke -->|No| again(["Ask to try again,<br/>nothing is sent"])
    spoke -->|Yes| hear["Gemini writes down<br/>the words"]
    hear --> worked{"Did it work?"}
    worked -->|Yes| box["Words appear in<br/>the message box"]
    worked -->|No| browser["Switch to the browser's own<br/>speech recognition, with a notice"]
    browser -->|user says it again| box
    box --> send["User reads them<br/>and presses Send"]
    send --> same(["Same path as<br/>a typed message"])
```

**Why speech never orders by itself:** a model can mishear. "Yes, but make it two" was once written down as an order for paneer biryani. So the user always sees the words before sending them, and a spoken "yes" passes the same check in code as a typed one.

| Choice | Reason |
|---|---|
| Gemini for speech to text, not Whisper | Whisper garbled Hinglish in our tests, and Gemini wrote the same kind of sentences correctly |
| Two Gemini models, tried on the same recording | If the first fails, the user doesn't have to repeat anything |
| The browser checks for silence before sending | Given a silent recording, the models made up an order |
| Groq's voice for English only | It has no Hindi voice, so Hinglish and Hindi use the browser's voice. "Listen" is hidden if the device has no suitable one |
| After a failure, 5 minutes on the browser's voice | Every message would otherwise wait for a service that is down |
| Login, size limits and a limit per minute for each user | Keeps one user from using up the free quota that everyone shares |

**What leaves the app:** recordings go to Google and English replies go to Groq. We store neither. A recording holds whatever the user says, just as a typed message does. The [README](README.md#voice) lists the limits and setup.

## 4. Data model

```mermaid
erDiagram
    users ||--|| profiles : has
    users ||--o{ auth_tokens : "signs in with"
    users ||--o| carts : has
    users ||--o{ confirmations : previews
    users ||--o{ orders : places
    users ||--o{ chat_messages : writes
    restaurants ||--o{ dishes : serves
    restaurants |o--o{ carts : "fills from"
    restaurants ||--o{ orders : receives
    carts ||--o{ cart_items : holds
    dishes ||--o{ cart_items : "is in"
    confirmations ||--o| orders : "is used by"
    orders ||--|{ order_items : contains
    dishes ||--o{ order_items : "was ordered in"

    users {
        uuid id PK
        text email "unique, any case"
        text password_hash
        boolean is_eval "test token users"
    }
    profiles {
        uuid user_id PK, FK
        enum diet
        text_array allergens
        enum city
        text address
        float lat
        float lng
        int budget "optional"
        int version
    }
    auth_tokens {
        text token_hash PK
        uuid user_id FK
        enum kind "session or api"
        timestamp expires_at
    }
    restaurants {
        text id PK "from the dataset"
        text name
        enum city
        text cuisine
        text description "never returned"
        float lat
        float lng
        float rating
        boolean is_open
    }
    dishes {
        text id PK "from the dataset"
        text restaurant_id FK
        text name
        enum veg_type
        boolean jain_friendly
        int spice_level "0 to 5"
        text_array allergens
        int price "rupees"
        int prep_minutes
    }
    carts {
        uuid user_id PK, FK
        text restaurant_id FK "one per cart"
        int version
    }
    cart_items {
        uuid user_id PK, FK
        text dish_id PK, FK
        int quantity "1 to 50"
    }
    confirmations {
        uuid id PK
        uuid user_id FK
        text token_hash "unique"
        int cart_version
        int profile_version
        int total
        boolean is_second
        timestamp expires_at
        timestamp consumed_at
    }
    orders {
        uuid id PK
        uuid user_id FK
        text restaurant_id FK
        uuid confirmation_id FK "unique"
        int total
        text address
        int eta_minutes
        timestamp placed_at
        timestamp cancelled_at
    }
    order_items {
        uuid order_id PK, FK
        text dish_id PK, FK
        text name "copied"
        int unit_price "copied"
        int quantity
    }
    chat_messages {
        uuid id PK
        uuid user_id FK
        text role
        jsonb parts
        timestamp created_at
    }
```

A separate `rate_limits` table counts calls per minute. It has no link to users and stores callers hashed. The full schema is in [schema.ts](src/db/schema.ts).

| Choice | What it prevents |
|---|---|
| `carts.version` and `profiles.version` go up on every change, and a confirmation stores both | Ordering something other than what was previewed, for example after a new allergy is saved |
| `orders.confirmation_id` is unique | Two orders from one "yes", even if two requests arrive together |
| Assistant tokens are made only in the web app, one per user, and can be turned off there | A leaked token being used to make more, or working forever |
| Tokens and confirmation ids are stored only as hashes, and passwords with argon2 | A leaked database being used to log in or place orders |
| Order items copy the name and price | An old bill changing when the menu does |
| No status column: it is worked out from `placed_at` when read | Orders getting stuck because a background job stopped |
| Allergies we can't check are saved, and then block every dish | Quietly dropping an allergy the dataset doesn't cover |
| The database itself checks prices, quantities, spice levels and budgets | Bad data getting in through a bug in the code |

## 5. Why each technology

| Technology | Reason, with an example |
|---|---|
| TypeScript | If `price` changes from a number to text, the code fails to compile before a customer sees a wrong bill. |
| Next.js + React | The website and server live in one project, so a change goes live in one deployment. |
| Vercel | Adds server capacity automatically when dinner traffic jumps. |
| PostgreSQL on Neon | One transaction uses up the confirmation id and creates the order, so a double tap on "Yes" gives one order. Pooling stops many app copies from using up connections. |
| Drizzle ORM | Queries are type-checked, so a misspelt column name shows up while coding. |
| MCP TypeScript SDK v2 | Claude, Cursor and Genie use the same 8 tools, so the peanut check is written once. |
| Vercel AI SDK | Streams replies, shows tool calls and makes switching AI providers easy. |
| Gemini, then Groq | If Gemini reaches its daily limit, Genie moves to Groq. |
| Gemini for listening, Groq for speaking | Both already power the chat, so voice needed no new service or key. |
| Zod | Rejects bad input, such as a quantity of -5, before it reaches the cart. |
| SSE | Order status flows one way, from server to user, so it is simpler than WebSockets. |
| GitHub Actions | Runs tests on every push, so a broken allergy check shows up within minutes. |

**Why not MongoDB?** Our data is related (users, restaurants, dishes, orders) and every dish has the same fields, which suits SQL. MongoDB would fit better if each restaurant's menu had a different structure.

## 6. Why a modular monolith

It is one app, deployed together, with strict boundaries between modules. An order must succeed or fail as a whole, which is simplest inside one database transaction. It scales by running more copies, because carts and chats are stored in the database, not in server memory.

| Trade-off | How we handle it |
|---|---|
| A bad release can affect every feature | Tests on every push, and rollback to the previous version. Vercel deploys each push to `main` itself, without waiting for CI, so tests are also run before pushing |
| Search can't be scaled separately | Fine at 120 restaurants; read replicas come first |
| If the database is down, ordering stops | Hosted Postgres, clear errors, and no order confirmed unless it was saved |
| Module boundaries can blur | Rules live only in `src/domain`, and API and MCP handlers stay thin. This is kept by review; a lint rule would be the next step |

**If usage grows:** add read replicas, then cache popular menus in Redis, then split out search. Genie follows if long chats need separate scaling. Cart, confirmation and orders stay together longest because they share one transaction.
