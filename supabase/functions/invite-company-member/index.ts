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
    const { data: authData, error: authError } = await callerClient.auth.getUser(token);
    const caller = authData.user;
    if (authError || !caller) return json({ error: "Your session is invalid. Please sign in again." }, 401);

    const body = await req.json();
    const companyId = String(body.company_id ?? "");
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "");

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)) {
      return json({ error: "A valid company is required." }, 400);
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Enter a valid employee email address." }, 400);
    }
    const allowedRoles = ["sales", "finance", "member", "viewer"];
    if (!allowedRoles.includes(role)) {
      return json({ error: "Choose one of the available employee roles." }, 400);
    }

    const { data: managerMembership, error: managerError } = await admin
      .from("company_members")
      .select("role,status")
      .eq("company_id", companyId)
      .eq("user_id", caller.id)
      .eq("status", "active")
      .maybeSingle();

    if (managerError) throw managerError;
    if (!managerMembership || !["owner", "admin", "manager"].includes(managerMembership.role)) {
      return json({ error: "Only an active company owner, admin, or manager can invite employees." }, 403);
    }

    const { data: company, error: companyError } = await admin
      .from("companies")
      .select("id,legal_name,trading_name,is_active")
      .eq("id", companyId)
      .maybeSingle();
    if (companyError) throw companyError;
    if (!company || !company.is_active) return json({ error: "This company workspace is unavailable." }, 404);

    let existingUser: { id: string; email?: string } | null = null;
    for (let page = 1; page <= 10; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      const match = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
      if (match) { existingUser = { id: match.id, email: match.email }; break; }
      if (data.users.length < 1000) break;
    }

    let invitedUserId: string;
    let invitationEmailSent = false;

    if (existingUser) {
      invitedUserId = existingUser.id;
    } else {
      const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: "https://ore-connect-liart.vercel.app/",
        data: { invitation_company_id: companyId, invitation_company_name: company.trading_name || company.legal_name || "OreConnect company" },
      });
      if (inviteError) {
        return json({ error: inviteError.message, code: "AUTH_INVITE_FAILED" }, 400);
      }
      if (!inviteData.user) throw new Error("Supabase did not return the invited user.");
      invitedUserId = inviteData.user.id;
      invitationEmailSent = true;
    }

    const { data: priorMembership, error: priorError } = await admin
      .from("company_members")
      .select("id,status")
      .eq("company_id", companyId)
      .eq("user_id", invitedUserId)
      .maybeSingle();
    if (priorError) throw priorError;
    if (priorMembership) {
      if (priorMembership.status === "active") return json({ error: "This person is already an active member of the company." }, 409);
      if (priorMembership.status === "suspended") return json({ error: "This person's company access is suspended. Restore access from team management instead of sending another invitation." }, 409);
      return json({ error: "An invitation for this person already exists in this company." }, 409);
    }

    const { error: insertError } = await admin.from("company_members").insert({
      company_id: companyId,
      user_id: invitedUserId,
      role,
      status: "invited",
      invited_by: caller.id,
    });
    if (insertError) throw insertError;

    return json({
      success: true,
      status: "invited",
      email,
      role,
      company_name: company.trading_name || company.legal_name || "Company",
      invitation_email_sent: invitationEmailSent,
      existing_account: Boolean(existingUser),
      message: invitationEmailSent
        ? "Invitation email sent. The employee must accept it before accessing this workspace."
        : "This email already has an OreConnect account. The membership invitation is pending; ask the employee to sign in and accept it in OreConnect.",
    });
  } catch (error) {
    console.error("invite-company-member error:", error);
    return json({ error: "The invitation could not be completed. Please try again or contact support." }, 500);
  }
});