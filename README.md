# Task 3 - API Design Review and Versioned Redesign

- `PART-A.md` - critique of the existing API
- `PART-B.md` - design of v2
- `server.ts` - Part C, the cancellation endpoint from the v2 design

## Requirements

Node.js 18 or newer.

## Install

```bash
npm install express
npm install -D tsx typescript @types/express @types/node
```

## Run

```bash
npm start
```

The server starts on http://localhost:3000

## The endpoint

```
POST /api/v2/orders/:id/cancellation
```

An `Idempotency-Key` header is required. Cancelling an order gives money back,
so if the client's request times out it does not know whether the cancel
happened and has to send it again. The key lets the server recognise that
repeat and return the same answer instead of cancelling a second time.

No request body is needed.

## Test data

The orders live in memory, so restarting the server resets them.

| id  | status    |
| --- | --------- |
| 7   | PENDING   |
| 8   | SHIPPED   |
| 9   | CANCELLED |

## All responses

**200 - cancelled** (order 7, first time)

```json
{
  "outcome": "cancelled",
  "status": "CANCELLED",
  "cancelled_at": "2026-08-30T16:59:33.046Z"
}
```

**200 - already cancelled** (order 9, or order 7 a second time)

```json
{
  "outcome": "already_cancelled",
  "status": "CANCELLED",
  "cancelled_at": "2026-08-01T10:00:00.000Z"
}
```

This is 200 and not an error on purpose. If the client's first request timed
out, it must be able to send it again without being told the cancel failed.
The `outcome` field is how the client tells the two cases apart.

**409 - not cancellable** (order 8)

```json
{
  "code": "order_not_cancellable",
  "current_status": "SHIPPED",
  "message": "A shipped order cannot be cancelled."
}
```

409 and not 500, because the server did not fail - the request is just not
allowed. 500 would make HTTP clients retry something that can never succeed.

**404 - not found** (any other id)

```json
{
  "code": "order_not_found",
  "message": "This order does not exist."
}
```

**400 - missing header**

```json
{
  "code": "idempotency_key_required",
  "message": "Send an Idempotency-Key header."
}
```

The client decides what happened from the status code and the `outcome` or
`code` field. It never has to read the `message` text, because messages can be
reworded or translated at any time.

## Try it

```bash
# cancel order 7
curl -i -X POST http://localhost:3000/api/v2/orders/7/cancellation \
  -H "Idempotency-Key: a1"

# same order, new key -> already_cancelled
curl -i -X POST http://localhost:3000/api/v2/orders/7/cancellation \
  -H "Idempotency-Key: a2"

# same key as the first request -> the saved answer, nothing happens again
curl -i -X POST http://localhost:3000/api/v2/orders/7/cancellation \
  -H "Idempotency-Key: a1"

# shipped order -> 409
curl -i -X POST http://localhost:3000/api/v2/orders/8/cancellation \
  -H "Idempotency-Key: a3"

# unknown order -> 404
curl -i -X POST http://localhost:3000/api/v2/orders/999/cancellation \
  -H "Idempotency-Key: a4"

# no header -> 400
curl -i -X POST http://localhost:3000/api/v2/orders/7/cancellation
```

In Postman: method `POST`, URL
`http://localhost:3000/api/v2/orders/7/cancellation`, and in the Headers tab
add `Idempotency-Key` with any value. No body.

## What is not implemented

Only the cancellation endpoint was required. The listing endpoint, cursor
pagination and the v1 compatibility layer are described in `PART-B.md` but not
built. Orders are kept in memory instead of a database.