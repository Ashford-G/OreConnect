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

  return (
    <section className="sub-center">
      <div className="sub-heading">
        <div><p className="sub-eyebrow">ORECONNECT MEMBERSHIP</p><h2>Free launch access</h2><p>All OreConnect company features are currently available free of charge while secure Visa/Mastercard subscriptions are being prepared.</p></div>
        <button className="sub-button secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>
      {loadMessage && <p className="sub-message" role="alert">{loadMessage}</p>}
      {!company ? <div className="sub-empty">Create or select a company to view its access.</div> : <>
        <div className="sub-current">
          <div><span>Company</span><strong>{company.legal_name || company.trading_name || "Your company"}</strong></div>
          <div><span>Current access</span><strong>Free launch access</strong></div>
          <div><span>Subscription payments</span><strong>Not active</strong></div>
        </div>
        <div className="sub-payment-notice" role="status">
          <ShieldCheck size={21}/>
          <div><strong>All features are unlocked during launch</strong><p>RFQs, quotation management, Dealbook, procurement, listings, team tools and the other company features are available without a subscription or payment.</p><p>Pro is planned at $49.99 per month, but it will remain inactive until the secure Visa/Mastercard gateway is implemented and launch is explicitly approved. No subscription payments are being collected now.</p></div>
        </div>
        <div className="sub-security-note"><ShieldCheck size={17}/><span>Your company's access and private records remain protected by company membership and role permissions.</span></div>
      </>}
    </section>
  );
}
