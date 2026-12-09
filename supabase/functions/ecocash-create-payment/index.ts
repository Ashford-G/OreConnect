import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});
const env = (key: string) => {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing server secret: ${key}`);
  return value;
};
const msisdn = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (/^07\d{8}$/.test(digits)) return `263${digits.slice(1)}`;
  if (/^2637\d{8}$/.test(digits)) return digits;
  throw new Error("Enter a valid Zimbabwe EcoCash number.");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method !== "POST") return out({ error: "Method not allowed" }, 405);
    const bearer = req.headers.get("Authorization");
    if (!bearer?.startsWith("Bearer ")) return out({ error: "Sign in required" }, 401);

    const url = env("SUPABASE_URL");
    const anon = env("SUPABASE_ANON_KEY");
    const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
    const userClient = createClient(url, anon, { global: { headers: { Authorization: bearer } } });
    const admin = createClient(url, serviceKey);
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return out({ error: "Invalid session" }, 401);

    const body = await req.json();
    const companyId = String(body.companyId || "");
    const planId = String(body.planId || "");
    const phone = msisdn(String(body.phone || ""));
    if (!companyId || !planId) return out({ error: "Choose a subscription plan first." }, 400);

    const { data: member, error: memberError } = await admin
      .from("company_members").select("role")
      .eq("company_id", companyId).eq("user_id", authData.user.id)
      .eq("status", "active").maybeSingle();
    if (memberError) throw memberError;
    if (!member || !["owner", "admin", "manager"].includes(member.role)) {
      return out({ error: "Company manager permission required" }, 403);
    }

    const { data: plan, error: planError } = await admin
      .from("subscription_plans").select("id,name,price,currency,billing_interval")
      .eq("id", planId).eq("is_active", true).eq("category", "paid").maybeSingle();
    if (planError) throw planError;
    if (!plan || plan.currency !== "USD") return out({ error: "Plan unavailable" }, 400);

    // Never accept a price supplied by the browser. The database plan is authoritative.
    const amount = Number(plan.price);
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) !== amount * 100) {
      return out({ error: "This plan has an invalid payment amount. Please contact support." }, 400);
    }
    const gatewayAmount = Number(amount.toFixed(2));

    // A free trial may be upgraded at any time. Only an existing paid subscription blocks checkout.
    const { data: activeRows, error: activeError } = await admin
      .from("company_subscriptions").select("id,is_trial")
      .eq("company_id", companyId).eq("status", "active")
      .gt("ends_at", new Date().toISOString());
    if (activeError) throw activeError;
    if ((activeRows || []).some((row) => row.is_trial !== true)) {
      return out({ error: "Your company already has an active paid subscription." }, 409);
    }

    // Avoid creating multiple simultaneous prompts for the same company.
    const { data: pending, error: pendingError } = await admin
      .from("ecocash_payment_attempts").select("id,plan_id,amount,client_correlator,created_at")
      .eq("company_id", companyId).eq("status", "pending")
      .gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (pendingError) throw pendingError;
    if (pending) {
      const { data: pendingPlan } = await admin
        .from("subscription_plans").select("name").eq("id", pending.plan_id).maybeSingle();
      return out({
        status: "pending",
        existing: true,
        attemptId: pending.id,
        planId: pending.plan_id,
        planName: pendingPlan?.name || "Subscription",
        amount: Number(pending.amount),
        currency: "USD",
        reference: pending.client_correlator,
        createdAt: pending.created_at,
        message: `Your previous ${pendingPlan?.name || "subscription"} payment request for $${Number(pending.amount).toFixed(2)} is still awaiting EcoCash confirmation. Check your phone for the approval prompt. Do not start another payment; use Check payment status to continue this request.`,
      }, 202);
    }

    const ref = `OC${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`;
    const { data: attempt, error: attemptError } = await admin
      .from("ecocash_payment_attempts")
      .insert({
        company_id: companyId,
        plan_id: plan.id,
        created_by: authData.user.id,
        customer_msisdn: phone,
        client_correlator: ref,
        amount: gatewayAmount,
      })
      .select("id")
      .single();
    if (attemptError) throw attemptError;

    const base = env("ECOCASH_API_BASE_URL").replace(/\/$/, "");
    const payload = {
      clientCorrelator: ref,
      referenceCode: ref,
      tranType: "MER",
      endUserId: phone,
      paymentAmount: {
        charginginformation: {
          amount: gatewayAmount,
          currency: "USD",
          description: `OreConnect ${plan.name} subscription`,
        },
        chargeMetaData: {
          channel: "WEB",
          purchaseCategoryCode: "Online Payment",
          onBeHalfOf: "ECOCASH",
        },
      },
      merchantCode: env("ECOCASH_MERCHANT_CODE"),
      merchantPin: env("ECOCASH_MERCHANT_PIN"),
      merchantNumber: env("ECOCASH_MERCHANT_NUMBER"),
      countryCode: "ZW",
      terminalID: env("ECOCASH_TERMINAL_ID"),
      location: Deno.env.get("ECOCASH_LOCATION") || "Harare",
      superMerchantName: Deno.env.get("ECOCASH_SUPER_MERCHANT_NAME") || "ORECONNECT",
      merchantName: Deno.env.get("ECOCASH_MERCHANT_NAME") || "ORECONNECT",
    };

    // Safe diagnostics: amount/plan/status only. Never log phone, PIN, username or password.
    console.info(JSON.stringify({
      event: "oreconnect_ecocash_charge_request",
      attemptId: attempt.id,
      planId: plan.id,
      planName: plan.name,
      amount: gatewayAmount,
      currency: "USD",
      correlator: ref,
    }));

    const response = await fetch(`${base}/transactions/amount/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${env("ECOCASH_USERNAME")}:${env("ECOCASH_PASSWORD")}`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const raw = await response.text();
    let result: Record<string, unknown> = {};
    try { result = raw ? JSON.parse(raw) : {}; } catch { result = { rawResponse: raw.slice(0, 1000) }; }

    console.info(JSON.stringify({
      event: "oreconnect_ecocash_charge_response",
      attemptId: attempt.id,
      httpStatus: response.status,
      responseCode: result.responseCode ?? null,
      transactionOperationStatus: result.transactionOperationStatus ?? null,
    }));

    if (!response.ok) {
      await admin.from("ecocash_payment_attempts")
        .update({ status: "failed", provider_response: result, updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      return out({ error: "EcoCash rejected the payment request. No subscription was activated.", details: result }, 502);
    }

    const state = String(result.transactionOperationStatus || "").toLowerCase();
    if (result.responseCode === "00" && state === "charged") {
      const { error: finalizeError } = await admin.rpc("finalize_ecocash_subscription_payment", {
        p_attempt_id: attempt.id,
        p_provider_reference: String(result.ecocashReference || ""),
        p_provider_response: result,
      });
      if (finalizeError) throw finalizeError;
      return out({ status: "paid", attemptId: attempt.id, reference: result.ecocashReference || ref, amount: gatewayAmount, currency: "USD" });
    }

    await admin.from("ecocash_payment_attempts")
      .update({ provider_response: result, updated_at: new Date().toISOString() })
      .eq("id", attempt.id);
    return out({
      status: "pending",
      attemptId: attempt.id,
      amount: gatewayAmount,
      currency: "USD",
      message: `EcoCash payment request sent for $${gatewayAmount.toFixed(2)}. Approve the matching amount on your phone, then check payment status.`,
    }, 202);
  } catch (error) {
    console.error("oreconnect_ecocash_create_payment_error", error instanceof Error ? error.message : "Unknown error");
    return out({ error: error instanceof Error ? error.message : "Payment could not be started" }, 500);
  }
});
