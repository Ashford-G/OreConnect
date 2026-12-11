import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import "./super-admin-dashboard.css";

const shortDate = (value) => value ? new Date(value).toLocaleString() : "—";

export default function SuperAdminDashboard({ onNavigate, onNotice }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [companies, setCompanies] = useState([]);
  const [audit, setAudit] = useState([]);
  const [stats, setStats] = useState({ companies: 0, users: 0, listings: 0, pending: 0 });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const admin = await supabase.rpc("is_platform_admin");
      if (admin.error || admin.data !== true) throw new Error("Your account does not have platform administrator access.");
      const [companyCount, userCount, listingCount, paymentCount, companyRows, auditRows] = await Promise.all([
        supabase.from("companies").select("id", { count: "exact", head: true }),
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("listings").select("id", { count: "exact", head: true }),
        supabase.from("subscription_payments").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("companies").select("id,legal_name,trading_name,verification_status,is_active,created_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("audit_events").select("id,actor_id,action,entity_type,entity_id,metadata,created_at,company_id").order("created_at", { ascending: false }).limit(40),
      ]);
      const failed = [companyCount, userCount, listingCount, paymentCount, companyRows, auditRows].find((r) => r.error);
      if (failed) throw failed.error;
      setStats({ companies: companyCount.count || 0, users: userCount.count || 0, listings: listingCount.count || 0, pending: paymentCount.count || 0 });
      setCompanies(companyRows.data || []);
      setAudit(auditRows.data || []);
    } catch (e) { setError(e.message || "Unable to load the administrator dashboard."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleCompany(company) {
    const next = !company.is_active;
    setBusy(company.id);
    try {
      const { error: rpcError } = await supabase.rpc("admin_set_company_active", {
        p_company_id: company.id, p_is_active: next, p_note: "Super Admin dashboard action",
      });
      if (rpcError) throw rpcError;
      onNotice?.("success", next ? "Company workspace restored." : "Company workspace suspended.");
      await load();
    } catch (e) { onNotice?.("error", e.message || "Company update failed."); }
    finally { setBusy(""); }
  }

  return <section className="sa-dashboard">
    <header className="sa-head">
      <div><span className="sa-eyebrow">ORECONNECT CONTROL CENTRE</span><h1>Super Admin</h1><p>Platform-wide administration and oversight.</p></div>
      <div className="sa-head-actions"><button onClick={load} disabled={loading}>Refresh</button><button className="sa-primary" onClick={() => onNavigate?.("subscriptions")}>Subscription records</button></div>
    </header>
    {error && <div className="sa-error">{error}</div>}
    <div className="sa-stats">
      <article><span>Registered companies</span><strong>{stats.companies}</strong></article>
      <article><span>Registered profiles</span><strong>{stats.users}</strong></article>
      <article><span>Marketplace listings</span><strong>{stats.listings}</strong></article>
      <article><span>Legacy pending payments</span><strong>{stats.pending}</strong></article>
    </div>
    <section className="sa-section">
      <div className="sa-section-head"><div><h2>Company oversight</h2><p>Latest 100 company workspaces.</p></div></div>
      {loading ? <p>Loading companies…</p> : companies.length === 0 ? <p>No companies found.</p> : <div className="sa-table-wrap"><table><thead><tr><th>Company</th><th>Verification</th><th>Workspace</th><th>Created</th><th>Action</th></tr></thead><tbody>
        {companies.map((c) => <tr key={c.id}><td><strong>{c.trading_name || c.legal_name || "Company"}</strong><small>{c.id}</small></td><td>{(c.verification_status || "unverified").replaceAll("_", " ")}</td><td><span className={c.is_active ? "sa-pill active" : "sa-pill suspended"}>{c.is_active ? "Active" : "Suspended"}</span></td><td>{shortDate(c.created_at)}</td><td><button disabled={busy === c.id} onClick={() => toggleCompany(c)}>{busy === c.id ? "Saving…" : c.is_active ? "Suspend" : "Restore"}</button></td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="sa-section">
      <div className="sa-section-head"><div><h2>Platform audit centre</h2><p>Recent recorded administrative and workspace activity.</p></div></div>
      {loading ? <p>Loading activity…</p> : audit.length === 0 ? <p>No audit events available.</p> : <div className="sa-audit-list">{audit.map((a) => <article key={a.id}><div><strong>{(a.action || "Activity").replaceAll(".", " · ")}</strong><small>{a.entity_type || "event"} · {a.entity_id || "—"}</small></div><time>{shortDate(a.created_at)}</time></article>)}</div>}
    </section>
  </section>;
}

