import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import "./subscription-center.css";

const ECOCASH_NUMBER = "0786231767";
const money = (value) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
const date = (value) => value ? new Date(value).toLocaleString() : "—";

export default function SubscriptionCenter({ session, company }) {
  const [admin, setAdmin] = useState(false);
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [payments, setPayments] = useState([]);
  const [planId, setPlanId] = useState("");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("pending");

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    const [adminResult, plansResult] = await Promise.all([
      supabase.rpc("is_platform_admin"),
      supabase.from("subscription_plans").select("*").eq("is_active", true).eq("category", "paid").order("price"),
    ]);
    setAdmin(Boolean(adminResult.data));
    setPlans(plansResult.data || []);
    if (company?.id) {
      const { data } = await supabase.from("company_subscriptions")
        .select("*, subscription_plans(name, price, currency, features)")
        .eq("company_id", company.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      setSubscription(data || null);
    } else setSubscription(null);
    if (adminResult.data) {
      const { data } = await supabase.from("subscription_payments")
        .select("*, companies(id, legal_name, trading_name), company_subscriptions(id, status, starts_at, ends_at, subscription_plans(name, price))")
        .order("created_at", { ascending: false }).limit(200);
      setPayments(data || []);
    }
  }, [session?.user?.id, company?.id]);

  useEffect(() => { load(); }, [load]);
  const selectedPlan = useMemo(() => plans.find((p) => p.id === planId), [plans, planId]);
  const filteredPayments = payments.filter((p) => filter === "all" || p.status === filter);

  async function submitPayment(event) {
    event.preventDefault();
    if (!company?.id || !selectedPlan || !reference.trim()) return;
    setBusy(true); setMessage("");
    try {
      let proofPath = null;
      if (proof) {
        const safeName = proof.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        proofPath = `${company.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("subscription-payment-proofs").upload(proofPath, proof, { upsert: false });
        if (uploadError) throw uploadError;
      }
      const { error } = await supabase.rpc("submit_subscription_payment", {
        p_company_id: company.id,
        p_plan_id: selectedPlan.id,
        p_amount: Number(selectedPlan.price),
        p_payment_reference: reference.trim(),
        p_proof_path: proofPath,
      });
      if (error) throw error;
      setReference(""); setProof(null); setMessage("Payment submitted. It will remain pending until an OreConnect admin verifies it.");
      await load();
    } catch (error) { setMessage(error.message || "Unable to submit payment."); }
    finally { setBusy(false); }
  }

  async function review(paymentId, decision) {
    const adminNote = note.trim();
    if (decision === "rejected" && !adminNote) {
      setMessage("Add a short reason before rejecting a payment.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.rpc("review_subscription_payment", {
        p_payment_id: paymentId, p_decision: decision, p_admin_note: adminNote || null,
      });
      if (error) throw error;
      setNote(""); setMessage(`Payment ${decision}.`);
      await load();
    } catch (error) { setMessage(error.message || "Unable to review payment."); }
    finally { setBusy(false); }
  }

  async function viewProof(path) {
    const { data, error } = await supabase.storage.from("subscription-payment-proofs").createSignedUrl(path, 60);
    if (error) { setMessage(error.message); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  if (!session) return <div className="sub-panel">Sign in to manage a company subscription.</div>;
  if (admin) return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">PLATFORM ADMINISTRATION</p><h2>Subscription payments</h2><p>Check the EcoCash transaction against your actual account records before approving.</p></div><button className="sub-button secondary" onClick={load}>Refresh queue</button></div>
      <div className="sub-stats"><div><span>Pending</span><strong>{payments.filter(p => p.status === "pending").length}</strong></div><div><span>Approved</span><strong>{payments.filter(p => p.status === "approved").length}</strong></div><div><span>Rejected</span><strong>{payments.filter(p => p.status === "rejected").length}</strong></div></div>
      <div className="sub-filters">{["pending","approved","rejected","all"].map(v => <button key={v} className={filter===v?"selected":""} onClick={()=>setFilter(v)}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div>
      {filteredPayments.length === 0 ? <div className="sub-empty">No {filter === "all" ? "" : filter} payment submissions yet.</div> : filteredPayments.map(payment => (
        <article className="sub-payment" key={payment.id}>
          <div className="sub-payment-top"><div><strong>{payment.companies?.legal_name || payment.companies?.trading_name || "Company"}</strong><small>{payment.company_id}</small></div><span className={`sub-status ${payment.status}`}>{payment.status}</span></div>
          <div className="sub-payment-grid"><div><small>Plan</small><b>{payment.company_subscriptions?.subscription_plans?.name || "Subscription"}</b></div><div><small>Amount</small><b>{money(payment.amount)}</b></div><div><small>EcoCash reference</small><b>{payment.payment_reference}</b></div><div><small>Submitted</small><b>{date(payment.created_at)}</b></div></div>
          {payment.proof_path && <button className="sub-link" onClick={() => viewProof(payment.proof_path)}>View uploaded proof</button>}
          {payment.status === "pending" && <div className="sub-review"><input value={note} onChange={e=>setNote(e.target.value)} placeholder="Admin note (required for rejection)" /><button disabled={busy} className="sub-button" onClick={()=>review(payment.id,"approved")}>Approve</button><button disabled={busy} className="sub-button danger" onClick={()=>review(payment.id,"rejected")}>Reject</button></div>}
          {payment.admin_note && <p className="sub-admin-note">Admin note: {payment.admin_note}</p>}
        </article>
      ))}
      {message && <p className="sub-message">{message}</p>}
    </section>
  );

  const isTrial = Boolean(subscription?.is_trial);
  const daysLeft = subscription?.ends_at ? Math.max(0, Math.ceil((new Date(subscription.ends_at).getTime()-Date.now())/86400000)) : 0;
  return (
    <section className="sub-center">
      <div className="sub-heading"><div><p className="sub-eyebrow">ORECONNECT MEMBERSHIP</p><h2>Company subscription</h2><p>Public marketplace browsing stays free. Company tools are available during your trial or active paid plan.</p></div></div>
      {!company ? <div className="sub-empty">Create or select a company to manage its subscription.</div> : <>
        <div className="sub-current"><div><span>Current company</span><strong>{company.legal_name || company.name || "Your company"}</strong></div><div><span>Current access</span><strong>{subscription?.status === "active" && daysLeft > 0 ? (isTrial ? `Free trial · ${daysLeft} day(s) left` : subscription.subscription_plans?.name || "Active plan") : subscription?.status || "No active plan"}</strong></div><div><span>Expires</span><strong>{date(subscription?.ends_at)}</strong></div></div>
        {subscription?.status === "pending" && <p className="sub-message">A payment is awaiting admin verification. You will receive access after approval.</p>}
        <div className="sub-plan-grid">{plans.map(plan => <article className={plan.name==="Professional"?"sub-plan featured":"sub-plan"} key={plan.id}><span>{plan.name==="Professional"?"MOST POPULAR":plan.name.toUpperCase()}</span><h3>{plan.name}</h3><strong>{money(plan.price)}<small>/ month</small></strong><p>{plan.description}</p><ul>{(plan.features?.tier==="starter"?["Company profile","Verification application","Up to 5 active listings","Receive enquiries and RFQs","Basic messaging","2 team accounts","Basic dashboard"]:plan.features?.tier==="professional"?["Everything in Starter","Unlimited active listings","Up to 10 team accounts","RFQ and quotation management","Procurement tracking","Dealbook and media gallery","Advanced dashboard and team roles"]:["Everything in Professional","Up to 30 team accounts","Custom onboarding","Future enterprise capabilities"]).map(item=><li key={item}>{item}</li>)}</ul><button className="sub-button" onClick={()=>setPlanId(plan.id)}>Choose {plan.name}</button></article>)}</div>
        <form className="sub-pay-form" onSubmit={submitPayment}><h3>Submit EcoCash payment</h3><p>Pay the selected USD plan to EcoCash number <strong>{ECOCASH_NUMBER}</strong>. Enter the transaction reference exactly as shown on your EcoCash confirmation.</p><label>Selected plan<select required value={planId} onChange={e=>setPlanId(e.target.value)}><option value="">Choose a plan</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name} — {money(p.price)}/month</option>)}</select></label>{selectedPlan && <p className="sub-amount">Amount due: <strong>{money(selectedPlan.price)}</strong></p>}<label>EcoCash payment reference<input required minLength={4} maxLength={120} value={reference} onChange={e=>setReference(e.target.value)} placeholder="Enter transaction reference" /></label><label>Payment proof (optional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setProof(e.target.files?.[0]||null)} /></label><button className="sub-button" disabled={busy || !selectedPlan}>{busy?"Submitting…":"Submit payment for verification"}</button></form>
      </>}
      {message && <p className="sub-message">{message}</p>}
    </section>
  );
}
