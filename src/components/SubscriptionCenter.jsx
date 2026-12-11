import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { CreditCard, ShieldCheck } from "lucide-react";
import "./subscription-center.css";

const money = (v) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(v || 0));
const date = (v) => v ? new Date(v).toLocaleString() : "—";

export default function SubscriptionCenter({ session, company }) {
  const [admin, setAdmin] = useState(false);
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [legacyPayments, setLegacyPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadMessage, setLoadMessage] = useState("");

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    setLoadMessage("");
    try {
      const [adminResult, plansResult] = await Promise.all([
        supabase.rpc("is_platform_admin"),
        supabase.from("subscription_plans").select("*").eq("is_active", true).eq("category", "paid").order("price"),
      ]);
      setAdmin(Boolean(adminResult.data));
      setPlans(plansResult.data || []);
      if (plansResult.error) setLoadMessage("Subscription plans are temporarily unavailable. Existing account access is unchanged.");

      if (company?.id) {
        const { data, error } = await supabase.from("company_subscriptions")
          .select("*,subscription_plans(name,price,features)")
          .eq("company_id", company.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (error) throw error;
        setSubscription(data || null);
      } else {
        setSubscription(null);
      }

      if (adminResult.data) {
        // Preserve historical payment records for audit visibility. New payments are disabled;
        // these legacy records are intentionally read-only and cannot activate subscriptions.
        const { data, error } = await supabase.from("subscription_payments")
          .select("*,companies(id,legal_name,trading_name),company_subscriptions(subscription_plans(name))")
          .order("created_at", { ascending: false }).limit(200);
        if (error) throw error;
        setLegacyPayments(data || []);
      } else {
        setLegacyPayments([]);
      }
    } catch (error) {
      setLoadMessage(error?.message || "Could not load subscription details. Please refresh.");
    } finally {
      setLoading(false);
    }
  }, [session?.user?.id, company?.id]);

  useEffect(() => { load(); }, [load]);

  if (!session) return <div className="sub-empty">Sign in to manage a company subscription.</div>;

  if (admin) return (
    <section className="sub-center">
      <div className="sub-heading">
        <div><p className="sub-eyebrow">PLATFORM ADMINISTRATION</p><h2>Subscription records</h2><p>Historical payment records are retained for audit purposes. New subscription payments are temporarily disabled while secure Visa/Mastercard checkout is prepared.</p></div>
        <button className="sub-button secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>
      <div className="sub-payment-notice" role="status">
        <CreditCard size={20}/>
        <div><strong>Card checkout is not live yet</strong><p>No new card charges are being accepted. Legacy payment records below are read-only and cannot be approved to activate a subscription.</p></div>
      </div>
      {loadMessage && <p className="sub-message" role="alert">{loadMessage}</p>}
      <div className="sub-legacy-heading"><h3>Legacy payment history</h3><span>{legacyPayments.length} records</span></div>
      {legacyPayments.length === 0 ? <div className="sub-empty">No historical subscription payments found.</div> : legacyPayments.map((payment) => (
        <article className="sub-payment" key={payment.id}>
          <div className="sub-payment-top"><div><strong>{payment.companies?.legal_name || payment.companies?.trading_name || "Company"}</strong><small>{payment.company_id}</small></div><span className={`sub-status ${payment.status}`}>{payment.status}</span></div>
          <div className="sub-payment-grid"><div><small>Plan</small><b>{payment.company_subscriptions?.subscription_plans?.name || "Subscription"}</b></div><div><small>Amount</small><b>{money(payment.amount)}</b></div><div><small>Reference</small><b>{payment.payment_reference || "—"}</b></div><div><small>Recorded</small><b>{date(payment.created_at)}</b></div></div>
          {payment.admin_note && <p className="sub-admin-note">{payment.admin_note}</p>}
        </article>
      ))}
    </section>
  );

  const daysLeft = subscription?.ends_at ? Math.max(0, Math.ceil((new Date(subscription.ends_at).getTime() - Date.now()) / 86400000)) : 0;
  const subscriptionLabel = subscription?.status === "active" && daysLeft > 0
    ? `${subscription.is_trial ? "Free trial" : subscription.subscription_plans?.name || "Paid plan"} · ${daysLeft} day(s) left`
    : subscription?.status || "No active paid plan";

  return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">ORECONNECT MEMBERSHIP</p><h2>Company subscription</h2><p>Public marketplace discovery remains free. Paid plans provide additional company tools and operating capacity.</p></div></div>
      {loadMessage && <p className="sub-message" role="alert">{loadMessage}</p>}
      {!company ? <div className="sub-empty">Create or select a company to manage its subscription.</div> : <>
        <div className="sub-current">
          <div><span>Company</span><strong>{company.legal_name || company.trading_name || "Your company"}</strong></div>
          <div><span>Current access</span><strong>{subscriptionLabel}</strong></div>
          <div><span>Expires</span><strong>{date(subscription?.ends_at)}</strong></div>
        </div>
        <div className="sub-payment-notice" role="status">
          <CreditCard size={21}/>
          <div><strong>Subscription payments are temporarily unavailable</strong><p>We are preparing secure Visa and Mastercard checkout for OreConnect. You will be able to enter your card details through a secure payment provider, just like a standard online subscription.</p><p>No card details or payments are being requested now. Existing account access and active subscriptions remain unchanged.</p></div>
        </div>
        <div className="sub-plan-grid">{plans.map((plan) => {
          const features = plan.features || {};
          const items = [
            `Up to ${features.active_listings < 0 ? "unlimited" : features.active_listings ?? 0} active listings`,
            `Up to ${features.team_accounts ?? 0} team accounts`,
            "Company profile and free standard verification application",
            "Receive enquiries and RFQs",
            ...(features.quotation_management ? ["RFQ and quotation management"] : []),
            ...(features.procurement_tracking ? ["Procurement tracking"] : []),
            ...(features.dealbook ? ["Dealbook and media gallery"] : []),
            ...(features.advanced_dashboard ? ["Advanced dashboard"] : []),
            ...(features.custom_onboarding ? ["Custom onboarding"] : []),
          ];
          return <article className={plan.name === "Professional" ? "sub-plan featured" : "sub-plan"} key={plan.id}>
            <span>{plan.name === "Professional" ? "MOST POPULAR" : plan.name.toUpperCase()}</span><h3>{plan.name}</h3>
            <strong>{money(plan.price)}<small>/ month</small></strong><p>{plan.description}</p>
            <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>
            <button className="sub-button" type="button" disabled aria-disabled="true">Temporarily unavailable</button>
          </article>;
        })}</div>
        {!loading && plans.length === 0 && <div className="sub-empty">Subscription plans are currently being configured. Your existing account remains available.</div>}
        <div className="sub-security-note"><ShieldCheck size={17}/><span>When checkout launches, card details will be handled by the payment provider. OreConnect will not store your full card number or security code.</span></div>
      </>}
    </section>
  );
}
