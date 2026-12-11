import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { CreditCard, ShieldCheck } from "lucide-react";
import "./subscription-center.css";

const money = (value) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
}).format(Number(value || 0));
const date = (value) => value ? new Date(value).toLocaleString() : "—";

const FREE_FEATURES = [
  "Company profile and company directory presence",
  "Browse the mining marketplace and discover companies",
  "Up to 5 active marketplace listings",
  "Basic company messaging and receive enquiries",
  "RFQs and quotation management",
  "Up to 2 team accounts",
  "Free standard company verification application",
];

const PRO_FEATURES = [
  "Everything included in Free",
  "Unlimited active marketplace listings",
  "Up to 30 team accounts with team roles",
  "Full RFQ, quotation and procurement management",
  "Dealbook and company media gallery",
  "Advanced dashboard and reporting",
  "Multiple sites and extended audit logs",
  "Priority support and custom onboarding",
];

export default function SubscriptionCenter({ session, company }) {
  const [admin, setAdmin] = useState(false);
  const [subscription, setSubscription] = useState(null);
  const [legacyPayments, setLegacyPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadMessage, setLoadMessage] = useState("");

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    setLoadMessage("");
    try {
      const adminResult = await supabase.rpc("is_platform_admin");
      if (adminResult.error) throw adminResult.error;
      const isAdmin = adminResult.data === true;
      setAdmin(isAdmin);

      if (company?.id) {
        const { data, error } = await supabase.from("company_subscriptions")
          .select("id,status,starts_at,ends_at,is_trial,subscription_plans(name,price,features)")
          .eq("company_id", company.id)
          .eq("status", "active")
          .lte("starts_at", new Date().toISOString())
          .gt("ends_at", new Date().toISOString())
          .order("ends_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        setSubscription(data || null);
      } else {
        setSubscription(null);
      }

      if (isAdmin) {
        // Historical records remain visible for audit purposes; the new checkout is disabled.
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
        <div><p className="sub-eyebrow">PLATFORM ADMINISTRATION</p><h2>Subscription records</h2><p>Historical payment records are retained for audit purposes. New subscription payments are disabled until secure Visa/Mastercard checkout is ready.</p></div>
        <button className="sub-button secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>
      <div className="sub-payment-notice" role="status">
        <CreditCard size={20}/>
        <div><strong>Card checkout is not live yet</strong><p>No new card charges are being accepted. Historical payment records below are read-only and cannot be approved to activate a subscription.</p></div>
      </div>
      {loadMessage && <p className="sub-message" role="alert">{loadMessage}</p>}
      <div className="sub-legacy-heading"><h3>Historical payment records</h3><span>{legacyPayments.length} records</span></div>
      {legacyPayments.length === 0 ? <div className="sub-empty">No historical subscription payments found.</div> : legacyPayments.map((payment) => (
        <article className="sub-payment" key={payment.id}>
          <div className="sub-payment-top"><div><strong>{payment.companies?.legal_name || payment.companies?.trading_name || "Company"}</strong><small>{payment.company_id}</small></div><span className={`sub-status ${payment.status}`}>{payment.status}</span></div>
          <div className="sub-payment-grid"><div><small>Plan</small><b>{payment.company_subscriptions?.subscription_plans?.name || "Historical subscription"}</b></div><div><small>Amount</small><b>{money(payment.amount)}</b></div><div><small>Reference</small><b>{payment.payment_reference || "—"}</b></div><div><small>Recorded</small><b>{date(payment.created_at)}</b></div></div>
          {payment.admin_note && <p className="sub-admin-note">{payment.admin_note}</p>}
        </article>
      ))}
    </section>
  );

  const isPro = !subscription?.is_trial && subscription?.subscription_plans?.name === "Pro";
  const subscriptionLabel = isPro ? "Pro · active" : "Free · permanent access";

  return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">ORECONNECT MEMBERSHIP</p><h2>Company subscription</h2><p>OreConnect has two plans: permanent Free access and one combined Pro membership.</p></div></div>
      {loadMessage && <p className="sub-message" role="alert">{loadMessage}</p>}
      {!company ? <div className="sub-empty">Create or select a company to manage its subscription.</div> : <>
        <div className="sub-current">
          <div><span>Company</span><strong>{company.legal_name || company.trading_name || "Your company"}</strong></div>
          <div><span>Current access</span><strong>{subscriptionLabel}</strong></div>
          <div><span>Plan expiry</span><strong>{isPro ? date(subscription.ends_at) : "No expiry"}</strong></div>
        </div>
        <div className="sub-payment-notice" role="status">
          <CreditCard size={21}/>
          <div><strong>Secure card checkout is not live yet</strong><p>Pro will cost $49.99 per month when Visa/Mastercard checkout launches. No card details or payments are being requested now. Free access remains available permanently.</p></div>
        </div>
        <div className="sub-plan-grid">
          <article className="sub-plan">
            <span>PERMANENT FREE PLAN</span>
            <h3>Free</h3>
            <strong>{money(0)}<small> / forever</small></strong>
            <p>For companies getting started and building their presence in the mining industry.</p>
            <ul>{FREE_FEATURES.map((item) => <li key={item}>{item}</li>)}</ul>
            <button className="sub-button current-plan" type="button" disabled>{isPro ? "Free plan included with Pro" : "Your current plan"}</button>
          </article>
          <article className="sub-plan featured">
            <span>ONE COMBINED PAID PLAN</span>
            <h3>Pro</h3>
            <div className="sub-price-line"><strong>{money(49.99)}<small> / month</small></strong><span className="sub-cancelled-price"><del>{money(74.99)}</del> <b>CANCELLED</b></span></div>
            <p>One complete package for established mining businesses, suppliers, contractors and growing organisations.</p>
            <ul>{PRO_FEATURES.map((item) => <li key={item}>{item}</li>)}</ul>
            <button className="sub-button" type="button" disabled aria-disabled="true">Available when card checkout launches</button>
          </article>
        </div>
        <div className="sub-security-note"><ShieldCheck size={17}/><span>When checkout launches, card details will be handled by the payment provider. OreConnect will not store your full card number or security code.</span></div>
      </>}
    </section>
  );
}
