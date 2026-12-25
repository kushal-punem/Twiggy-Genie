# Eval results

Run on 2026-12-25 against http://localhost:3101.

| Measure | Result |
|---|---|
| Task success | 5 of 5 (100%) |
| Constraint violations | 0 |
| Average tool calls per request | 5.4 |
| Time per reply | median 7.3 s, 95th percentile 12.5 s |
| Cost at paid prices | $0.0089 per request, $0.044 for the run |
| Models | gemini-3.5-flash-lite (13 replies), gemini-3.1-flash-lite (2 replies) |

| # | Request | City | Result | Tool calls | Ordered | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | 4 | ₹272 |  |
| 4 | something nice | Delhi | pass | 7 | ₹92 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | 7 | ₹2720 |  |
| 8 | chicken biryani for two | Mumbai | pass | 4 | ₹462 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | 5 | ₹272 |  |
