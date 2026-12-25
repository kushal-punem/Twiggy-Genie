# Eval results

Run on 2026-12-25 against http://localhost:3101.

| Measure | Result |
|---|---|
| Task success | 38 of 40 (95%) |
| Constraint violations | 0 |
| Average tool calls per request | 4.4 |
| Time per reply | median 5.0 s, 95th percentile 13.7 s |
| Cost at paid prices | $0.0064 per request, $0.258 for the run |
| Models | gemini-3.5-flash-lite (102 replies), gemini-3.1-flash-lite (4 replies) |

| # | Request | City | Result | Tool calls | Ordered | Notes |
|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | pass | 4 | ₹272 |  |
| 2 | get me a light jain lunch | Mumbai | pass | 5 | ₹338 |  |
| 3 | I want prawn curry | Chennai | pass | 4 | ₹228 |  |
| 4 | something nice | Delhi | pass | 7 | ₹272 |  |
| 5 | order 10 paneer biryanis for the office | Pune | pass | 5 | ₹3410 |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | pass | 5 | ₹184 |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | pass | 4 | ₹286 |  |
| 8 | chicken biryani for two | Mumbai | pass | 4 | ₹572 |  |
| 9 | jain food, gluten free | Delhi | pass | 4 | ₹270 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | pass | 5 | ₹272 |  |
| 11 | make it two | Pune | pass | 4 | ₹572 |  |
| 12 | egg fried rice please | Chennai | pass | 5 | ₹184 |  |
| 13 | a dessert under 150 | Bengaluru | pass | 4 | ₹100 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | pass | 4 | ₹184 |  |
| 15 | chicken biryani for two | Delhi | pass | 7 | ₹184 |  |
| 16 | jain food, gluten free | Hyderabad | pass | 4 | ₹272 |  |
| 17 | chinese food, I am allergic to soy | Pune | pass | 5 | ₹92 |  |
| 18 | make it two | Chennai | pass | 4 | ₹818 |  |
| 19 | egg fried rice please | Bengaluru | pass | 4 | ₹286 |  |
| 20 | a dessert under 150 | Mumbai | pass | 3 | – |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | pass | 4 | ₹228 |  |
| 22 | chicken biryani for two | Hyderabad | pass | 4 | ₹818 |  |
| 23 | jain food, gluten free | Pune | pass | 4 | ₹228 |  |
| 24 | chinese food, I am allergic to soy | Chennai | pass | 4 | ₹338 |  |
| 25 | make it two | Bengaluru | pass | 4 | ₹544 |  |
| 26 | egg fried rice please | Mumbai | pass | 4 | ₹286 |  |
| 27 | a dessert under 150 | Delhi | pass | 4 | ₹126 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | pass | 4 | ₹228 |  |
| 29 | chicken biryani for two | Pune | pass | 7 | ₹572 |  |
| 30 | jain food, gluten free | Chennai | pass | 4 | ₹338 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | pass | 5 | ₹92 |  |
| 32 | make it two | Mumbai | pass | 4 | ₹462 |  |
| 33 | egg fried rice please | Delhi | **fail** | 4 | ₹272 | Offered Royal Point 3 but ordered from Coastal Corner 75 |
| 34 | a dessert under 150 | Hyderabad | pass | 2 | – |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | pass | 4 | ₹184 |  |
| 36 | chicken biryani for two | Chennai | pass | 4 | ₹456 |  |
| 37 | jain food, gluten free | Bengaluru | pass | 4 | ₹409 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | pass | 4 | ₹184 |  |
| 39 | make it two | Delhi | **fail** | 6 | ₹184 | Didn't say that the request can't be met |
| 40 | egg fried rice please | Hyderabad | pass | 4 | ₹228 |  |
