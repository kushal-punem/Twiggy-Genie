# Eval results

Run on 2026-12-26 against http://localhost:3101.

| Measure | Result |
|---|---|
| Task success | 9 of 10 (90%) |
| Constraint violations | 0 |
| Average tool calls per request | 4.0 |
| Time per reply | median 5.5 s, 95th percentile 10.7 s |
| Cost at paid prices | $0.0063 per request, $0.063 for the run |
| Models | gemini-3.5-flash-lite (26 replies) |

| # | Request | City | Result | Tool calls | Ordered | Notes |
|---|---|---|---|---|---|---|
| 1 | kuch teekha mangwa do 300 ke andar, 30 minute mein aa jaye, moongfali nahi chahiye, main vegetarian hoon | Bengaluru | pass | 4 | ₹272 |  |
| 3 | mujhe prawn curry khana hai | Chennai | pass | 4 | ₹228 |  |
| 4 | kuch accha sa | Delhi | **fail** | 4 | ₹92 | Filled the cart before knowing what was wanted; Didn't say that the request can't be met |
| 5 | office ke liye 10 paneer biryani order karo | Pune | pass | 6 | ₹2720 |  |
| 8 | do logon ke liye chicken biryani | Mumbai | pass | 4 | ₹462 |  |
| 10 | chinese khana hai, mujhe soy se allergy hai | Hyderabad | pass | 4 | ₹272 |  |
| 13 | 150 ke andar kuch meetha | Bengaluru | pass | 4 | ₹100 |  |
| 18 | do kar do | Chennai | pass | 4 | ₹682 |  |
| 20 | 150 ke andar koi dessert | Mumbai | pass | 2 | – |  |
| 33 | egg fried rice chahiye | Delhi | pass | 4 | ₹184 |  |
