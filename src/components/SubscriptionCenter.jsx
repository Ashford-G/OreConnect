import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import "./subscription-center.css";

const money = (v) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(v || 0));
const date = (v) => v ? new Date(v).toLocaleString() : "—";

export default function SubscriptionCenter({ session, company }) {
  const [admin, setAdmin] = useState(false);
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [planId, setPlanId] = useState("");
  const [phone, setPhone] = useState("");
  const [attemptId, setAttemptId] = useState("");
  const [pendingPayment, setPendingPayment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("pending");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    const [a, p] = await Promise.all([
      supabase.rpc("is_platform_admin"),
      supabase.from("subscription_plans").select("*").eq("is_active", true).eq("category", "paid").order("price"),
    ]);
    setAdmin(Boolean(a.data));
    setPlans(p.data || []);
    if (company?.id) {
      const { data } = await supabase.from("company_subscriptions")
        .select("*,subscription_plans(name,price,features)")
        .eq("company_id", company.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      setSubscription(data || null);

      // Restore an outstanding EcoCash attempt after refresh or returning to this page.
      const { data: pendingAttempt, error: pendingAttemptError } = await supabase
        .from("ecocash_payment_attempts")
        .select("id,plan_id,amount,client_correlator,created_at")
        .eq("company_id", company.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingAttemptError) {
        console.warn("Could not restore pending EcoCash payment", pendingAttemptError.message);
      } else if (pendingAttempt) {
        setAttemptId(pendingAttempt.id);
        setPendingPayment(pendingAttempt);
        setPlanId(pendingAttempt.plan_id);
        setMessage("A previous EcoCash payment is still awaiting confirmation. Check its status before starting another payment.");
      } else {
        setAttemptId("");
        setPendingPayment(null);
      }
    } else {
      setAttemptId("");
      setPendingPayment(null);
    }
    if (a.data) {
      const { data } = await supabase.from("subscription_payments")
        .select("*,companies(id,legal_name,trading_name),company_subscriptions(subscription_plans(name))")
        .order("created_at", { ascending: false }).limit(200);
      setPayments(data || []);
    }
  }, [session?.user?.id, company?.id]);

  useEffect(() => { load(); }, [load]);
  const selectedPlan = useMemo(() => plans.find(p => p.id === planId), [plans, planId]);
  const filtered = payments.filter(p => filter === "all" || p.status === filter);

  async function readFunctionError(error, fallback) {
    let payload = null;
    try {
      const response = error?.context;
      if (response && typeof response.clone === "function") {
        payload = await response.clone().json();
      }
    } catch { /* The response may not contain JSON. */ }
    return {
      message: payload?.message || payload?.error || error?.message || fallback,
      payload,
    };
  }

  async function startPayment(e) {
    e.preventDefault();
    if (attemptId) {
      setMessage("A payment is already awaiting confirmation. Check its status before requesting another EcoCash prompt.");
      return;
    }
    if (!company?.id || !selectedPlan || !phone.trim()) return;
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("ecocash-create-payment", {
        body: { companyId: company.id, planId: selectedPlan.id, phone: phone.trim() },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (data?.attemptId) {
        setAttemptId(data.attemptId);
        setPendingPayment({
          id: data.attemptId,
          plan_id: data.planId || selectedPlan.id,
          amount: data.amount ?? selectedPlan.price,
          client_correlator: data.reference || data.clientCorrelator || "—",
          created_at: data.createdAt || new Date().toISOString(),
        });
      }
      if (data?.status === "paid") {
        setMessage(`Payment confirmed by EcoCash. Your ${selectedPlan.name} subscription is active.`);
        setAttemptId("");
        setPendingPayment(null);
        await load();
      } else {
        setMessage(data?.message || `EcoCash has received the $${Number(data?.amount ?? selectedPlan.price).toFixed(2)} payment request for ${selectedPlan.name}. Check your phone for the EcoCash approval prompt. If no prompt appears, wait briefly and use Check payment status below. Do not submit another payment while this one is pending.`);
      }
    } catch (err) {
      const { message: errorMessage, payload } = await readFunctionError(err, "Could not start EcoCash payment. Please try again.");
      if (payload?.attemptId) {
        setAttemptId(payload.attemptId);
        setPendingPayment({
          id: payload.attemptId,
          plan_id: payload.planId || selectedPlan.id,
          amount: payload.amount ?? selectedPlan.price,
          client_correlator: payload.reference || "—",
          created_at: payload.createdAt || new Date().toISOString(),
        });
        setPlanId(payload.planId || selectedPlan.id);
      }
      setMessage(payload?.message || errorMessage);
    } finally { setBusy(false); }
  }

  async function checkPayment() {
    if (!attemptId) return;
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("ecocash-check-payment", { body: { attemptId } });
      if (error) throw error;
      if (data?.status === "paid") {
        setMessage("Payment confirmed. Your subscription is now active.");
        setAttemptId("");
        setPendingPayment(null);
        await load();
      } else if (data?.status === "failed") {
        setMessage(data?.message || "EcoCash did not complete this payment. You can start a new payment.");
        setAttemptId("");
        setPendingPayment(null);
      } else setMessage(data?.message || "EcoCash has not confirmed the payment yet. Keep this page open and check again shortly. Do not submit another payment while this one is pending.");
    } catch (err) {
      const { message: errorMessage, payload } = await readFunctionError(err, "Could not check payment status.");
      setMessage(payload?.message || errorMessage);
    }
    finally { setBusy(false); }
  }

  async function review(paymentId, decision) {
    if (decision === "rejected" && !note.trim()) {
      setMessage("Add a reason before rejecting this payment.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.rpc("review_subscription_payment", {
        p_payment_id: paymentId, p_decision: decision, p_admin_note: note.trim() || null,
      });
      if (error) throw error;
      setNote("");
      setMessage(`Payment ${decision}.`);
      await load();
    } catch (err) { setMessage(err.message || "Could not review payment."); }
    finally { setBusy(false); }
  }

  if (!session) return <div className="sub-empty">Sign in to manage a company subscription.</div>;

  if (admin) return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">PLATFORM ADMINISTRATION</p><h2>Subscription payments</h2><p>EcoCash API-confirmed payments activate automatically. This queue is retained for older/manual submissions.</p></div><button className="sub-button secondary" onClick={load}>Refresh</button></div>
      <div className="sub-filters">{["pending","approved","rejected","all"].map(v=><button key={v} className={filter===v?"selected":""} onClick={()=>setFilter(v)}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div>
      {filtered.length===0 ? <div className="sub-empty">No payment submissions in this view.</div> : filtered.map(p=>(
        <article className="sub-payment" key={p.id}>
          <div className="sub-payment-top"><div><strong>{p.companies?.legal_name || p.companies?.trading_name || "Company"}</strong><small>{p.company_id}</small></div><span className={`sub-status ${p.status}`}>{p.status}</span></div>
          <div className="sub-payment-grid"><div><small>Plan</small><b>{p.company_subscriptions?.subscription_plans?.name || "Subscription"}</b></div><div><small>Amount</small><b>{money(p.amount)}</b></div><div><small>Reference</small><b>{p.payment_reference}</b></div><div><small>Submitted</small><b>{date(p.created_at)}</b></div></div>
          {p.status==="pending" && <div className="sub-review"><input value={note} onChange={e=>setNote(e.target.value)} placeholder="Admin note (required to reject)" /><button disabled={busy} className="sub-button" onClick={()=>review(p.id,"approved")}>Approve</button><button disabled={busy} className="sub-button danger" onClick={()=>review(p.id,"rejected")}>Reject</button></div>}
          {p.admin_note && <p className="sub-admin-note">{p.admin_note}</p>}
        </article>
      ))}
      {message && <p className="sub-message">{message}</p>}
    </section>
  );

  const daysLeft = subscription?.ends_at ? Math.max(0, Math.ceil((new Date(subscription.ends_at).getTime()-Date.now())/86400000)) : 0;
  return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">ORECONNECT MEMBERSHIP</p><h2>Company subscription</h2><p>Public marketplace discovery remains free. Paid plans unlock higher operating limits and company tools.</p></div></div>
      {!company ? <div className="sub-empty">Create or select a company to manage its subscription.</div> : <>
        <div className="sub-current">
          <div><span>Company</span><strong>{company.legal_name || company.trading_name || "Your company"}</strong></div>
          <div><span>Current access</span><strong>{subscription?.status==="active" && daysLeft>0 ? `${subscription.is_trial?"Free trial":subscription.subscription_plans?.name || "Paid plan"} · ${daysLeft} day(s) left` : subscription?.status || "No active plan"}</strong></div>
          <div><span>Expires</span><strong>{date(subscription?.ends_at)}</strong></div>
        </div>
        <div className="sub-plan-grid">{plans.map(plan=>{
          const f=plan.features||{};
          const items=[
            `Up to ${f.active_listings<0?"unlimited":f.active_listings??0} active listings`,
            `Up to ${f.team_accounts??0} team accounts`,
            "Company profile and verification application",
            "Receive enquiries and RFQs",
            ...(f.quotation_management?["RFQ and quotation management"]:[]),
            ...(f.procurement_tracking?["Procurement tracking"]:[]),
            ...(f.dealbook?["Dealbook and media gallery"]:[]),
            ...(f.advanced_dashboard?["Advanced dashboard"]:[]),
            ...(f.custom_onboarding?["Custom onboarding"]:[]),
          ];
          return <article className={plan.name==="Professional"?"sub-plan featured":"sub-plan"} key={plan.id}>
            <span>{plan.name==="Professional"?"MOST POPULAR":plan.name.toUpperCase()}</span><h3>{plan.name}</h3>
            <strong>{money(plan.price)}<small>/ month</small></strong><p>{plan.description}</p>
            <ul>{items.map(x=><li key={x}>{x}</li>)}</ul>
            <button className="sub-button" onClick={()=>setPlanId(plan.id)}>Choose {plan.name}</button>
          </article>;
        })}</div>
        <form className="sub-pay-form" onSubmit={startPayment}>
          <h3>Pay securely with EcoCash</h3>
          <p>Choose your plan, enter the EcoCash number to charge and tap Pay. EcoCash sends the PIN confirmation prompt to that phone. OreConnect never asks for or stores your EcoCash PIN.</p>
          <label>Selected plan<select required value={planId} onChange={e=>setPlanId(e.target.value)}><option value="">Choose a plan</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name} — {money(p.price)}/month</option>)}</select></label>
          {selectedPlan && <p className="sub-amount">Amount: <strong>{money(selectedPlan.price)}</strong></p>}
          <label>EcoCash phone number<input required inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="0771234567" /></label>
          <button className="sub-button" disabled={busy || !selectedPlan || Boolean(attemptId)}>{busy?"Contacting EcoCash…":attemptId?"Payment awaiting confirmation":"Pay with EcoCash"}</button>
        </form>
        {attemptId && <aside className="sub-pending-panel" aria-live="polite">
          <div className="sub-pending-heading">
            <div><span className="sub-status pending">Awaiting EcoCash confirmation</span><h3>Payment request details</h3></div>
            <strong>{money(pendingPayment?.amount ?? selectedPlan?.price ?? 0)}</strong>
          </div>
          <div className="sub-pending-grid">
            <div><span>Plan</span><b>{plans.find(p => p.id === (pendingPayment?.plan_id || planId))?.name || selectedPlan?.name || "Selected plan"}</b></div>
            <div><span>Payment reference</span><b>{pendingPayment?.client_correlator || attemptId}</b></div>
            <div><span>Requested</span><b>{date(pendingPayment?.created_at)}</b></div>
          </div>
          <p>Look for an EcoCash approval prompt on the phone number you entered. If it appears, approve the matching amount using your EcoCash PIN only in the official EcoCash prompt. OreConnect will never ask for your PIN.</p>
          <p>If no prompt appeared, do not pay again yet. Wait a moment, then check the transaction status below. A pending status means EcoCash has not sent a final confirmation.</p>
          <button type="button" className="sub-button secondary" disabled={busy} onClick={checkPayment}>{busy?"Checking EcoCash…":"Check payment status"}</button>
        </aside>}
      </>}
      {message && <p className="sub-message">{message}</p>}
    </section>
  );
}
