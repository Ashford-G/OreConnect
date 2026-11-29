import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://ore-connect-liart.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Sign in is required." }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const token = authHeader.slice(7);
    const { data, error } = await callerClient.auth.getUser(token);
    if (error || !data.user) return json({ error: "Your session is invalid. Please sign in again." }, 401);

    const body = await req.json().catch(() => ({}));
    const companyId = String(body.company_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)) {
      return json({ error: "A valid company invitation is required." }, 400);
    }

    const { data: membership, error: membershipError } = await admin
      .from("company_members")
      .select("id,status,role")
      .eq("company_id", companyId)
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership || membership.status !== "invited") {
      return json({ error: "No pending invitation was found for this account and company." }, 404);
    }

    const { error: updateError } = await admin
      .from("company_members")
      .update({ status: "active" })
      .eq("id", membership.id)
      .eq("user_id", data.user.id)
      .eq("status", "invited");
    if (updateError) throw updateError;

    return json({ success: true, status: "active", role: membership.role, message: "You have joined the company workspace." });
  } catch (error) {
    console.error("accept-company-invitation error:", error);
    return json({ error: "The invitation could not be accepted. Please try again." }, 500);
  }
});