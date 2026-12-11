const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  return new Response(JSON.stringify({
    error: "EcoCash payment checks are disabled for OreConnect. Existing subscription records are retained; no new EcoCash payments can be processed.",
    code: "PAYMENT_METHOD_DISABLED",
  }), {
    status: 410,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
});
