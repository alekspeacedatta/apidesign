    Part B - v2 design

1) Pagination

Offset pagination (page=3) does not work here because a page number is just a
position in the list. If a new order is created while I am reading page 2,
everything shifts down by one, so the last order of page 2 shows up again as
the first order of page 3 and I see it twice. If an order disappears from the
list, everything shifts up and one order jumps from page 3 to page 2, which I
already read, so I never see it. Nothing throws an error, I just get
duplicates and missing rows.

So in v2 I would use cursor pagination instead. The server sorts by created_at
plus id (id as a tiebreaker), because those never change, and returns a cursor
which is basically a bookmark of the last item I got:

GET /api/v2/orders?limit=50
GET /api/v2/orders?cursor=abc123&limit=50

{
  "data": [ ... ],
  "page": { "next_cursor": "abc123", "has_more": true }
}

The next request asks for what comes after that point, not for "position 100",
so new orders appearing in the middle do not shift what I already read.
I would not return a total count by default, because counting all rows on every
request is expensive and the number is already outdated by the time it arrives.

2) Cancellation

The client should be able to tell the cases apart from the status code and a
fixed code field, without reading the message text. Messages get reworded or
translated and then everyone's code breaks.

POST /api/v2/orders/7/cancellation

200 { "outcome": "cancelled", "status": "CANCELLED", "cancelled_at": "..." }
200 { "outcome": "already_cancelled", "status": "CANCELLED", "cancelled_at": "..." }
409 { "code": "order_not_cancellable", "current_status": "SHIPPED" }
404 { "code": "order_not_found" }

Already cancelled stays 200, not an error, because if my request times out I do
not know if it worked and I have to send it again - if the retry returned an
error I would show "cancel failed" to a user whose order is actually cancelled.
Not cancellable is 409 and not 500, because the server did not fail, the request
is just not allowed, and 409 tells clients not to retry.

I would also require an Idempotency-Key header on cancel, because cancelling
probably triggers a refund. The client sends a unique key, the server saves the
result under that key, and if the same key comes again it returns the saved
answer instead of refunding a second time.

3) Migration

v1 stays exactly as it is, at the same URLs, and v2 goes to /api/v2. v1 only
gets additive fixes (status field, currency, created_at, deleted_at, error
codes), so nobody has to change anything.

v1 lives for 12 months from the day v2 is released. The plan:

- month 0: v2 released, deprecation announced by email
- month 3: v1 responses start sending Deprecation and Sunset headers with the
  shutdown date
- months 9, 10, 11: short planned outages of v1 (1 hour, then 4 hours, then
  24 hours), announced in advance, so consumers who ignored the emails notice
  while they still have time
- month 12: v1 returns 410 Gone

To measure who is still on v1, every consumer uses an API key, and I log the
version, the API key and the route for every request. The important number is
how many different API keys use v1 each week, not the total number of requests.
Total requests are mostly from two or three big consumers, so it can drop to
almost zero while ten small consumers are still there, including one whose
script runs once a month. I would only shut v1 down when every remaining key
has been contacted, not just when traffic looks low.

For partial updates: PUT in v1 is documented as full replace but really merges,
and consumers depend on that. I would not fix it. v2 gets PATCH for partial
updates (omitted fields stay, null clears a field) and v2 has no PUT at all, so
the same confusion cannot happen again. v1 PUT keeps merging forever, and only
the documentation gets corrected to describe what it actually does.

4) Rate limiting on GET /api/v2/orders

Limits are per API key, not per IP, because many users can share one IP and one
consumer should not block another. Say 600 requests per minute.

Every response includes:

RateLimit-Policy: 600;w=60
RateLimit: limit=600, remaining=412, reset=37

When the limit is hit:

429 Too Many Requests
Retry-After: 37
{ "code": "rate_limited", "retry_after_seconds": 37 }

What the client should do: look at "remaining" on every response and slow down
before it reaches zero, instead of using 429 as a signal. When it does get 429,
wait the number of seconds from Retry-After, plus a small random extra amount,
because if all clients wait exactly the same time they all come back at the same
second and overload the server again. Also it should not open more parallel
requests to get around the limit, because they all count against the same limit
anyway.