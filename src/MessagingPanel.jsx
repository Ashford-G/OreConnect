import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageCircle, Send, RefreshCw, MessageSquare, Bell, Pencil, Check, X } from "lucide-react";
import { supabase } from "./lib/supabase";
import "./oreconnect-message-edit.css";

const label = (c) => c?.trading_name || c?.legal_name || "Mining company";
const dateTime = (v) => v ? new Date(v).toLocaleString() : "";
const supplierTypes = ["mining_contractor", "equipment_supplier", "consumables_supplier", "logistics_provider", "assay_lab", "professional_services", "rental_provider", "other"];

export default function MessagingPanel({ session, companies, activeCompany, rfqs = [], quotes = [], flash, initialConversationId = "" }) {
  const [conversations, setConversations] = useState([]);
  const [partners, setPartners] = useState({});
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState({});
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState("");
  const [editingMessageId, setEditingMessageId] = useState("");
  const [editDraft, setEditDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [directory, setDirectory] = useState([]);
  const [partnerRole, setPartnerRole] = useState("supplier");
  const [partnerId, setPartnerId] = useState("");

  const companyMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.id, c])), [companies]);
  const partnerOptions = useMemo(() => directory.filter((c) => c.id !== activeCompany?.id && (partnerRole === "buyer" ? c.business_type === "buyer_offtaker" : supplierTypes.includes(c.business_type))), [directory, activeCompany?.id, partnerRole]);

  const loadConversations = useCallback(async () => {
    if (!activeCompany?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.from("conversations").select("id,rfq_id,listing_id,company_one_id,company_two_id,created_at")
        .or(`company_one_id.eq.${activeCompany.id},company_two_id.eq.${activeCompany.id}`).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const rows = data || [];
      setConversations(rows);
      const ids = [...new Set(rows.map((c) => c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id))];
      if (ids.length) {
        const result = await supabase.from("companies").select("id,legal_name,trading_name,business_type,city,verification_status").in("id", ids);
        if (result.error) throw result.error;
        setPartners(Object.fromEntries((result.data || []).map((c) => [c.id, c])));
      } else setPartners({});
      const counts = {};
      await Promise.all(rows.map(async (c) => {
        const { count, error: countError } = await supabase.from("messages").select("id", { count: "exact", head: true })
          .eq("conversation_id", c.id).neq("sender_company_id", activeCompany.id).is("read_at", null);
        if (!countError) counts[c.id] = count || 0;
      }));
      setUnread(counts);
      if (selected && !rows.some((c) => c.id === selected)) setSelected("");
      if (!selected && rows.length && !initialConversationId) setSelected(rows[0].id);
    } catch (e) { flash?.(e.message || "Unable to load conversations.", "error"); }
    finally { setLoading(false); }
  }, [activeCompany?.id, selected, flash, initialConversationId]);

  const loadDirectory = useCallback(async () => {
    const { data, error } = await supabase.from("companies").select("id,legal_name,trading_name,business_type,city,verification_status")
      .eq("is_active", true).order("created_at", { ascending: false }).limit(150);
    if (!error) setDirectory(data || []);
  }, []);

  const loadMessages = useCallback(async () => {
    if (!selected) { setMessages([]); return; }
    const { data, error } = await supabase.from("messages").select("id,conversation_id,sender_id,sender_company_id,body,read_at,created_at,edited_at")
      .eq("conversation_id", selected).order("created_at", { ascending: true }).limit(300);
    if (error) { flash?.(error.message, "error"); return; }
    setMessages(data || []);
    if (activeCompany?.id) {
      const { error: readError } = await supabase.rpc("mark_company_conversation_read", { p_conversation_id: selected, p_company_id: activeCompany.id });
      if (readError) flash?.("Messages loaded, but read status could not be updated: " + readError.message, "error");
      else setUnread((current) => ({ ...current, [selected]: 0 }));
    }
  }, [selected, activeCompany?.id, flash]);

  useEffect(() => { loadDirectory(); }, [loadDirectory]);
  useEffect(() => { loadConversations(); }, [loadConversations]);
  useEffect(() => { if (initialConversationId) setSelected(initialConversationId); }, [initialConversationId]);
  useEffect(() => { loadMessages(); }, [loadMessages]);
  useEffect(() => {
    if (!activeCompany?.id) return undefined;
    const channel = supabase.channel(`oreconnect-company-inbox-${activeCompany.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (payload) => {
        if (payload.new?.conversation_id === selected && payload.eventType === "INSERT") {
          setMessages((current) => current.some((m) => m.id === payload.new.id) ? current : [...current, payload.new]);
          if (payload.new.sender_company_id !== activeCompany.id) {
            supabase.rpc("mark_company_conversation_read", { p_conversation_id: selected, p_company_id: activeCompany.id });
          }
        }
        if (payload.new?.conversation_id === selected && payload.eventType === "UPDATE") {
          setMessages((current) => current.map((m) => m.id === payload.new.id ? { ...m, ...payload.new } : m));
        }
        loadConversations();
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeCompany?.id, selected, loadConversations]);

  useEffect(() => { setPartnerId(""); }, [partnerRole]);

  const startConversation = async (event) => {
    event.preventDefault();
    if (!partnerId || !activeCompany?.id) return;
    setStarting(true);
    try {
      const { data, error } = await supabase.rpc("start_company_conversation", {
        p_my_company_id: activeCompany.id, p_other_company_id: partnerId, p_listing_id: null,
      });
      if (error) throw error;
      await loadConversations();
      setSelected(data);
      flash?.("Conversation opened. You can now message this company.");
    } catch (e) { flash?.(e.message || "Could not start this conversation.", "error"); }
    finally { setStarting(false); }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !selected || !activeCompany?.id || !session?.user?.id) return;
    const { error } = await supabase.from("messages").insert({ conversation_id: selected, sender_id: session.user.id, sender_company_id: activeCompany.id, body });
    if (error) { flash?.(error.message, "error"); return; }
    setDraft(""); await loadMessages(); await loadConversations();
  };

  const beginEdit = (message) => {
    if (message.sender_id !== session?.user?.id) return;
    setEditingMessageId(message.id);
    setEditDraft(message.body || "");
  };

  const cancelEdit = () => {
    setEditingMessageId("");
    setEditDraft("");
  };

  const saveEdit = async (message) => {
    const body = editDraft.trim();
    if (!body || !message?.id || message.sender_id !== session?.user?.id) return;
    if (body === message.body) return cancelEdit();
    setSavingEdit(true);
    const { data, error } = await supabase.from("messages")
      .update({ body, edited_at: new Date().toISOString() })
      .eq("id", message.id)
      .eq("sender_id", session.user.id)
      .select("id,conversation_id,sender_id,sender_company_id,body,read_at,created_at,edited_at")
      .single();
    setSavingEdit(false);
    if (error) {
      flash?.(error.message || "Unable to edit this message.", "error");
      return;
    }
    setMessages((current) => current.map((item) => item.id === data.id ? data : item));
    cancelEdit();
    flash?.("Message updated.");
  };

  if (!activeCompany) return null;
  const totalUnread = Object.values(unread).reduce((sum, n) => sum + n, 0);
  return <section className="panel ore-message-panel">
    <div className="panel-heading"><div><span className="eyebrow">BUYER–SUPPLIER COMMUNICATION</span><h2><MessageCircle size={19}/> Messages {totalUnread > 0 && <span className="ore-unread-total"><Bell size={13}/> {totalUnread} unread</span>}</h2></div>
      <button type="button" className="btn btn-secondary btn-small" onClick={() => { loadConversations(); loadDirectory(); }} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    <form className="ore-start-chat" onSubmit={startConversation}>
      <label>Company type<select value={partnerRole} onChange={(e) => setPartnerRole(e.target.value)}><option value="supplier">Suppliers & service providers</option><option value="buyer">Buyers / offtakers</option></select></label>
      <label>Company<select value={partnerId} onChange={(e) => setPartnerId(e.target.value)}><option value="">Choose buyer or supplier</option>{partnerOptions.map((p) => <option key={p.id} value={p.id}>{label(p)}{p.city ? ` · ${p.city}` : ""}</option>)}</select></label>
      <button className="btn btn-primary btn-small" disabled={starting || !partnerId}><MessageSquare size={14}/>{starting ? "Opening…" : "Open conversation"}</button>
    </form>
    <div className="ore-chat-layout"><aside className="ore-chat-list">
      {conversations.length === 0 ? <p className="muted">No conversations yet. Choose a buyer or supplier above to start one.</p> : conversations.map((c) => {
        const otherId = c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id;
        const count = unread[c.id] || 0;
        return <button type="button" key={c.id} className={selected === c.id ? "ore-chat-item active" : "ore-chat-item"} onClick={() => setSelected(c.id)}>
          <strong>{label(partners[otherId] || companyMap[otherId])}</strong><small>{count > 0 ? `${count} unread message${count === 1 ? "" : "s"}` : "Business conversation"} · {c.id.slice(0, 8)}</small>{count > 0 && <span className="ore-unread-badge">{count}</span>}
        </button>;
      })}
    </aside><div className="ore-chat-thread">{!selected ? <div className="ore-chat-empty">Select a company conversation to view messages.</div> : <>
      <div className="ore-chat-messages">{messages.length === 0 ? <p className="muted">No messages yet. Start the discussion below.</p> : messages.map((m) => <div key={m.id} className={m.sender_id === session?.user?.id ? "ore-message mine" : "ore-message"}>
        {editingMessageId === m.id ? <>
          <textarea className="ore-message-edit-input" value={editDraft} maxLength={5000} onChange={(e) => setEditDraft(e.target.value)} aria-label="Edit message" />
          <div className="ore-message-edit-actions">
            <button type="button" className="btn btn-primary btn-small" disabled={!editDraft.trim() || savingEdit} onClick={() => saveEdit(m)}><Check size={13}/>{savingEdit ? "Saving…" : "Save"}</button>
            <button type="button" className="btn btn-secondary btn-small" disabled={savingEdit} onClick={cancelEdit}><X size={13}/> Cancel</button>
          </div>
        </> : <>
          <p>{m.body}</p>
          <small>{m.sender_id === session?.user?.id ? "You" : "Company team"} · {dateTime(m.created_at)}{m.edited_at ? " · Edited" : ""}</small>
          {m.sender_id === session?.user?.id && <button type="button" className="ore-message-edit-button" onClick={() => beginEdit(m)} aria-label="Edit message"><Pencil size={12}/> Edit</button>}
        </>}
      </div>)}</div>
      <form className="ore-chat-compose" onSubmit={sendMessage}><input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={5000} placeholder="Write a message…" aria-label="Message"/><button className="btn btn-primary btn-small" disabled={!draft.trim()}><Send size={15}/> Send</button></form>
    </>}</div></div>
    <p className="muted ore-message-note">Messages are visible to members of the participating companies. New messages appear in the inbox with an unread count. Do not send payment credentials or sensitive personal information.</p>
  </section>;
}
