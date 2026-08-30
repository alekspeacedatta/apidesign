import express from "express";

const app = express();
app.use(express.json());

type Status = "PENDING" | "SHIPPED" | "CANCELLED";

type Order = {
  id: string;
  status: Status;
  cancelled_at: string | null;
};

const orders: Order[] = [
  { id: "7", status: "PENDING", cancelled_at: null },
  { id: "8", status: "SHIPPED", cancelled_at: null },
  { id: "9", status: "CANCELLED", cancelled_at: "2026-08-01T10:00:00.000Z" },
];

const alreadyAnswered = new Map<string, { status: number; body: object }>();

// --- the endpoint ----------------------------------------------------------

app.post("/api/v2/orders/:id/cancellation", (req, res) => {
  // Cancelling gives money back, so the client must send a unique key.
  // If its request times out and it sends the same request again,
  // we recognise the key and just repeat the old answer.
  const key = req.header("Idempotency-Key");

  if (!key) {
    return res.status(400).json({
      code: "idempotency_key_required",
      message: "Send an Idempotency-Key header.",
    });
  }

  const old = alreadyAnswered.get(key);
  if (old) {
    return res.status(old.status).json(old.body);
  }

  // Send the answer and remember it.
  function answer(status: number, body: object) {
    alreadyAnswered.set(key!, { status, body });
    return res.status(status).json(body);
  }

  const order = orders.find((o) => o.id === req.params.id);

  // Order does not exist.
  if (!order) {
    return answer(404, {
      code: "order_not_found",
      message: "This order does not exist.",
    });
  }

  // Already cancelled. Still 200, because sending cancel twice must be safe.
  if (order.status === "CANCELLED") {
    return answer(200, {
      outcome: "already_cancelled",
      status: order.status,
      cancelled_at: order.cancelled_at,
    });
  }

  // Shipped. 409, not 500 - the server is fine, the request is just not allowed.
  if (order.status !== "PENDING") {
    return answer(409, {
      code: "order_not_cancellable",
      current_status: order.status,
      message: "A shipped order cannot be cancelled.",
    });
  }

  // Cancel it.
  order.status = "CANCELLED";
  order.cancelled_at = new Date().toISOString();

  return answer(200, {
    outcome: "cancelled",
    status: order.status,
    cancelled_at: order.cancelled_at,
  });
});

app.listen(3000, () => console.log("http://localhost:3000"));