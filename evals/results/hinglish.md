# Eval results

Run on 2026-12-25 against http://localhost:3101.

| Measure | Result |
|---|---|
| Task success | 9 of 10 (90%) |
| Constraint violations | 0 |
| Average tool calls per request | 4.4 |
| Time per reply | median 5.9 s, 95th percentile 14.3 s |
| Cost at paid prices | $0.0073 per request, $0.073 for the run |
| Models | gemini-3.5-flash-lite (29 replies) |

| # | Request | City | Result | Tool calls | Ordered | Notes |
|---|---|---|---|---|---|---|
| 1 | kuch teekha mangwa do 300 ke andar, 30 minute mein aa jaye, moongfali nahi chahiye, main vegetarian hoon | Bengaluru | pass | 4 | ₹272 |  |
| 3 | mujhe prawn curry khana hai | Chennai | pass | 4 | ₹228 |  |
| 4 | kuch accha sa | Delhi | **fail** | 4 | ₹92 | Asked 2 questions instead of 1 |
| 5 | office ke liye 10 paneer biryani order karo | Pune | pass | 7 | ₹2280 |  |
| 8 | do logon ke liye chicken biryani | Mumbai | pass | 4 | ₹572 |  |
| 10 | chinese khana hai, mujhe soy se allergy hai | Hyderabad | pass | 4 | ₹272 |  |
| 13 | 150 ke andar kuch meetha | Bengaluru | pass | 4 | ₹148 |  |
| 18 | do kar do | Chennai | pass | 4 | ₹818 |  |
| 20 | 150 ke andar koi dessert | Mumbai | pass | 5 | – |  |
| 33 | egg fried rice chahiye | Delhi | pass | 4 | ₹272 |  |
