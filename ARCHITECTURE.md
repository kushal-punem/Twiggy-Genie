# Twiggy Genie: Architecture

Twiggy Genie lets a user order food by chat, either in our own web app (Genie) or from any MCP-capable assistant such as Claude or Cursor.

**Main idea:** the AI model suggests, and code decides what is allowed. Every safety rule lives in one domain layer that no entry point can bypass.

> Status: design, 22 December 2026. The data model section will be added once the database schema is built.

## 1. High-level design

```mermaid
flowchart TB
    customer["Customer<br/>web browser"]
    assistants["AI assistants<br/>Claude, Cursor, Inspector"]
    gemini["Gemini Flash-Lite<br/>main LLM"]
    groq["Groq<br/>fallback LLM"]
    github["GitHub Actions<br/>lint, types, tests"]
    dataset["Twiggy dataset<br/>120 restaurants, 3,000 dishes"]

    subgraph app["One Next.js app, TypeScript, hosted on Vercel"]
        web["Genie web app<br/>React: chat, cart, tracking"]
        agent["Genie agent<br/>Vercel AI SDK, waits for yes"]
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
    agent -->|same MCP tools| mcp
    agent --> gemini
    agent -.->|fallback| groq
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

**Its limit:** an id proves that a preview happened, not that a person said yes. Genie therefore also checks in code that a new "yes" arrived after the preview. Outside assistants rely on their own tool-approval step.

## 3. Why each technology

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
| Zod | Rejects bad input, such as a quantity of -5, before it reaches the cart. |
| SSE | Order status flows one way, from server to user, so it is simpler than WebSockets. |
| GitHub Actions | Runs tests on every push, so a broken allergy check is caught before release. |

**Why not MongoDB?** Our data is related (users, restaurants, dishes, orders) and every dish has the same fields, which suits SQL. MongoDB would fit better if each restaurant's menu had a different structure.

## 4. Why a modular monolith

It is one app, deployed together, with strict boundaries between modules. An order must succeed or fail as a whole, which is simplest inside one database transaction. It scales by running more copies, because carts and chats are stored in the database, not in server memory.

| Trade-off | How we handle it |
|---|---|
| A bad release can affect every feature | Tests on every push, and rollback to the previous version |
| Search can't be scaled separately | Fine at 120 restaurants; read replicas come first |
| If the database is down, ordering stops | Hosted Postgres, clear errors, and no order confirmed unless it was saved |
| Module boundaries can blur | Modules use only each other's public functions, checked by a lint rule |

**If usage grows:** add read replicas, then cache popular menus in Redis, then split out search. Genie follows if long chats need separate scaling. Cart, confirmation and orders stay together longest because they share one transaction.
