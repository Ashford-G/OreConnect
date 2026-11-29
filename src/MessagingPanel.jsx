import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageCircle, Send, RefreshCw, MessageSquare } from "lucide-react";
import { supabase } from "./lib/supabase";

const label = (c) => c?.trading_name || c?.legal_name || "Mining company";
const dateTime = (v) => v ? new Date(v).toLocaleString() : "";

export default function MessagingPanel({ session, companies, activeCompany, rfqs, quotes, flash, initialConversationId = "" }) {
  const [conversations, setConversations] = useState([]);
  const [partners, setPartners] = useState({});
  const [messages, setMessages] = useState([]);
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [rfqId, setRfqId] = useState("");
  const [partnerId, setPartnerId] = useState("");

  const companyMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.id, c])), [companies]);

  const loadConversations = useCallback(async () => {
    if (!activeCompany?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.from("conversations")
        .select("id,rfq_id,listing_id,company_one_id,company_two_id,created_at")
        .or(`company_one_id.eq.${activeCompany.id},company_two_id.eq.${activeCompany.id}`)
        .order("created_at", { ascending: false }).limit(60);
      if (error) throw error;
      const rows = data || [];
      setConversations(rows);
      const otherIds = [...new Set(rows.map((c) => c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id))];
      if (otherIds.length) {
        const result = await supabase.from("companies")
          .select("id,legal_name,trading_name,business_type,city,verification_status")
          .in("id", otherIds);
        if (result.error) throw result.error;
        setPartners(Object.fromEntries((result.data || []).map((c) => [c.id, c])));
      } else setPartners({});
      if (selected && !rows.some((c) => c.id === selected)) setSelected("");
      if (!selected && rows.length && !initialConversationId) setSelected(rows[0].id);
    } catch (e) {
      flash?.(e.message || "Unable to load conversations.", "error");
    } finally {
      setLoading(false);
    }
  }, [activeCompany?.id, selected, flash, initialConversationId]);

  const loadMessages = useCallback(async () => {
    if (!selected) { setMessages([]); return; }
    const { data, error } = await supabase.from("messages")
      .select("id,conversation_id,sender_id,sender_company_id,body,read_at,created_at")
      .eq("conversation_id", selected).order("created_at", { ascending: true }).limit(250);
    if (error) { flash?.(error.message, "error"); return; }
    setMessages(data || []);
  }, [selected, flash]);

  useEffect(() => { loadConversations(); }, [loadConversations]);
  useEffect(() => { if (initialConversationId) setSelected(initialConversationId); }, [initialConversationId]);
  useEffect(() => { loadMessages(); }, [loadMessages]);

  useEffect(() => {
    if (!selected) return undefined;
    const channel = supabase.channel(`oreconnect-messages-${selected}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${selected}` }, (payload) => {
        setMessages((current) => current.some((m) => m.id === payload.new.id) ? current : [...current, payload.new]);
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [selected]);

  const rfqOptions = useMemo(() => (rfqs || []).filter((r) => {
    const hasParticipation = r.buyer_company_id === activeCompany?.id ||
      quotes.some((q) => q.rfq_id === r.id && q.supplier_company_id === activeCompany?.id);
    return hasParticipation;
  }), [rfqs, quotes, activeCompany?.id]);

  const partnerOptions = useMemo(() => {
    const rfq = rfqOptions.find((r) => r.id === rfqId);
    if (!rfq || !activeCompany?.id) return [];
    if (rfq.buyer_company_id === activeCompany.id) {
      return [...new Set(quotes.filter((q) => q.rfq_id === rfq.id).map((q) => q.supplier_company_id))]
        .filter((id) => id !== activeCompany.id).map((id) => ({ id, name: companyMap[id] ? label(companyMap[id]) : "Supplier company" }));
    }
    return [{ id: rfq.buyer_company_id, name: "RFQ buyer" }];
  }, [rfqOptions, rfqId, activeCompany?.id, quotes, companyMap]);

  useEffect(() => {
    if (!partnerOptions.some((p) => p.id === partnerId)) setPartnerId(partnerOptions[0]?.id || "");
  }, [partnerOptions, partnerId]);

  const startConversation = async (event) => {
    event.preventDefault();
    if (!rfqId || !partnerId || !activeCompany?.id) return;
    setStarting(true);
    try {
      const { data, error } = await supabase.rpc("start_conversation", {
        p_rfq_id: rfqId,
        p_my_company_id: activeCompany.id,
        p_other_company_id: partnerId,
      });
      if (error) throw error;
      await loadConversations();
      setSelected(data);
      flash?.("Conversation opened.");
    } catch (e) {
      flash?.(e.message || "Could not start this conversation.", "error");
    } finally { setStarting(false); }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !selected || !activeCompany?.id || !session?.user?.id) return;
    const { error } = await supabase.from("messages").insert({
      conversation_id: selected,
      sender_id: session.user.id,
      sender_company_id: activeCompany.id,
      body,
    });
    if (error) { flash?.(error.message, "error"); return; }
    setDraft("");
    await loadMessages();
  };

  if (!activeCompany) return null;

  return (
    <section className="panel ore-message-panel">
      <div className="panel-heading">
        <div><span className="eyebrow">BUYER–SUPPLIER COMMUNICATION</span><h2><MessageCircle size={19} /> Messages</h2></div>
        <button type="button" className="btn btn-secondary btn-small" onClick={loadConversations} disabled={loading}><RefreshCw size={14} /> Refresh</button>
      </div>
      <form className="ore-start-chat" onSubmit={startConversation}>
        <label>Request for quotation
          <select value={rfqId} onChange={(e) => setRfqId(e.target.value)}>
            <option value="">Choose an RFQ you participate in</option>
            {rfqOptions.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        </label>
        <label>Company
          <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} disabled={!partnerOptions.length}>
            <option value="">Choose buyer or supplier</option>
            {partnerOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-small" disabled={starting || !partnerId}><MessageSquare size={14} /> {starting ? "Opening…" : "Open conversation"}</button>
      </form>
      <div className="ore-chat-layout">
        <aside className="ore-chat-list">
          {conversations.length === 0 ? <p className="muted">No conversations yet. Choose an RFQ above to contact its buyer or a participating supplier.</p> :
            conversations.map((c) => {
              const otherId = c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id;
              return <button type="button" key={c.id} className={selected === c.id ? "ore-chat-item active" : "ore-chat-item"} onClick={() => setSelected(c.id)}>
                <strong>{label(partners[otherId])}</strong><small>RFQ conversation · {c.id.slice(0, 8)}</small>
              </button>;
            })}
        </aside>
        <div className="ore-chat-thread">
          {!selected ? <div className="ore-chat-empty">Select a conversation to view messages.</div> : <>
            <div className="ore-chat-messages">
              {messages.length === 0 ? <p className="muted">No messages yet. Start the discussion below.</p> :
                messages.map((m) => <div key={m.id} className={m.sender_id === session?.user?.id ? "ore-message mine" : "ore-message"}>
                  <p>{m.body}</p><small>{m.sender_id === session?.user?.id ? "You" : "Company team"} · {dateTime(m.created_at)}</small>
                </div>)}
            </div>
            <form className="ore-chat-compose" onSubmit={sendMessage}>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={5000} placeholder="Write a message…" aria-label="Message" />
              <button className="btn btn-primary btn-small" disabled={!draft.trim()}><Send size={15} /> Send</button>
            </form>
          </>}
        </div>
      </div>
      <p className="muted ore-message-note">Messages are visible to members of the participating companies. Do not send payment credentials or sensitive personal information.</p>
    </section>
  );
}

