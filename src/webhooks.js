export async function emitWebhook(event, payload) {
  const url = process.env.WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, payload, ts: new Date().toISOString() }),
    });
  } catch (e) {
    console.error("[webhook] failed", e);
  }
}
