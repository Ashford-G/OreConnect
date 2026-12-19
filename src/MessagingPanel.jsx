import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageCircle, Send, RefreshCw, MessageSquare, Bell, Pencil, Check, X, Star, Archive, Inbox, MailPlus, Search } from "lucide-react";
import { supabase } from "./lib/supabase";
import "./oreconnect-message-edit.css";

const label = (c) => c?.trading_name || c?.legal_name || "Mining company";
const dateTime = (v) => v ? new Date(v).toLocaleString() : "";
const supplierTypes = ["mine_operator", "mining_contractor", "equipment_supplier", "consumables_supplier", "logistics_provider", "assay_lab", "professional_services", "rental_provider", "other"];

export default function MessagingPanel({ session, companies, activeCompany, rfqs = [], quotes = [], flash, initialConversationId = "" }) {
  const [conversations, setConversations] = useState([]);
  const [partners, setPartners] = useState({});
  const [messages, setMessages] = useState([]);
  const [sentConversationIds, setSentConversationIds] = useState([]);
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
  const [partnerSearch, setPartnerSearch] = useState("");
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [folder, setFolder] = useState("inbox");
  const [conversationSearch, setConversationSearch] = useState("");
  const [showNewMessage, setShowNewMessage] = useState(false);
  const storageKey = `oreconnect-message-folders-${session?.user?.id || "guest"}-${activeCompany?.id || "none"}`;
  const [folderMarks, setFolderMarks] = useState({});
  useEffect(() => {
    try { setFolderMarks(JSON.parse(localStorage.getItem(storageKey) || "{}")); }
    catch { setFolderMarks({}); }
  }, [storageKey]);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(folderMarks)); } catch {}
  }, [storageKey, folderMarks]);
  const toggleMark = (id, key) => setFolderMarks((current) => ({
    ...current, [id]: { ...(current[id] || {}), [key]: !current[id]?.[key] }
  }));

  const companyMap = useMemo(() => Object.fromEntries(companies.map((c) => [c.id, c])), [companies]);
  const partnerOptions = useMemo(() => directory.filter((c) => c.id !== activeCompany?.id && (partnerRole === "buyer" ? c.business_type === "buyer_offtaker" : supplierTypes.includes(c.business_type))), [directory, activeCompany?.id, partnerRole]);
  const matchingPartnerOptions = useMemo(() => {
    const term = partnerSearch.trim().toLowerCase();
    if (!term) return [];
    return partnerOptions.filter((company) =>
      [company.trading_name, company.legal_name, company.city]
        .filter(Boolean).some((value) => value.toLowerCase().includes(term))
    ).slice(0, 12);
  }, [partnerOptions, partnerSearch]);

  const loadConversations = useCallback(async () => {
    if (!activeCompany?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.from("conversations").select("id,rfq_id,listing_id,company_one_id,company_two_id,created_at")
        .or(`company_one_id.eq.${activeCompany.id},company_two_id.eq.${activeCompany.id}`).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const rows = data || [];
      setConversations(rows);
      if (rows.length) {
        const sentResult = await supabase.from("messages").select("conversation_id")
          .eq("sender_company_id", activeCompany.id).in("conversation_id", rows.map((row) => row.id));
        if (!sentResult.error) setSentConversationIds([...new Set((sentResult.data || []).map((row) => row.conversation_id))]);
      } else setSentConversationIds([]);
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
    setDirectoryLoading(true);
    const { data, error } = await supabase.from("companies").select("id,legal_name,trading_name,business_type,city,verification_status")
      .eq("is_active", true).order("created_at", { ascending: false }).limit(1000);
    if (error) flash?.(error.message || "Company directory could not be loaded.", "error");
    else setDirectory(data || []);
    setDirectoryLoading(false);
  }, [flash]);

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

  useEffect(() => { setPartnerId(""); setPartnerSearch(""); }, [partnerRole]);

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
  const visibleConversations = conversations.filter((c) => {
    const marks = folderMarks[c.id] || {};
    const inFolder = folder === "archived" ? !!marks.archived
      : folder === "starred" ? !!marks.starred && !marks.archived
      : folder === "sent" ? !marks.archived && sentConversationIds.includes(c.id)
      : !marks.archived;
    if (!inFolder) return false;
    const otherId = c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id;
    const partner = partners[otherId] || companyMap[otherId];
    const searchText = `${label(partner)} ${partner?.city || ""} ${partner?.business_type || ""}`.toLowerCase();
    return !conversationSearch.trim() || searchText.includes(conversationSearch.trim().toLowerCase());
  });
  const selectedConversation = conversations.find((c) => c.id === selected);
  const selectedPartnerId = selectedConversation
    ? (selectedConversation.company_one_id === activeCompany.id ? selectedConversation.company_two_id : selectedConversation.company_one_id)
    : "";
  const selectedPartner = selectedPartnerId ? (partners[selectedPartnerId] || companyMap[selectedPartnerId]) : null;
  return <section className="panel ore-message-panel ore-message-redesign">
    <div className="ore-mail-heading"><div><span className="eyebrow">ORECONNECT WORKSPACE</span><h2><MessageCircle size={21}/> Messages</h2><p>Keep every buyer, supplier and partner conversation in one place.</p></div>
      <div className="ore-mail-actions"><span className="ore-unread-total"><Bell size={13}/> {totalUnread} unread</span><button type="button" className="btn btn-secondary btn-small" onClick={() => { loadConversations(); loadDirectory(); }} disabled={loading}><RefreshCw size={14}/> Refresh</button><button type="button" className="btn btn-primary btn-small" onClick={() => setShowNewMessage((v) => !v)}><MailPlus size={15}/> New message</button></div></div>
    <nav className="ore-mail-folders" aria-label="Message folders">
      {[["inbox","Inbox",Inbox],["sent","Sent",Send],["archived","Archived",Archive],["starred","Starred",Star]].map(([id,title,Icon]) => <button type="button" key={id} className={folder===id?"active":""} onClick={()=>setFolder(id)}><Icon size={15}/>{title}{id==="inbox"&&totalUnread>0?<b>{totalUnread}</b>:null}</button>)}
    </nav>
    {showNewMessage && <form className="ore-start-chat ore-new-message" onSubmit={startConversation}>
      <strong>Start a new conversation</strong>
      <label>Company type<select value={partnerRole} onChange={(e) => setPartnerRole(e.target.value)}><option value="supplier">Suppliers & service providers</option><option value="buyer">Buyers / offtakers</option></select></label>
      <label>Company
        <input
          type="search"
          value={partnerSearch}
          onChange={(e) => {
            setPartnerSearch(e.target.value);
            setPartnerId("");
          }}
          placeholder="Search company name…"
          autoComplete="off"
          aria-label="Search buyer or supplier company"
          aria-expanded={!!partnerSearch.trim()}
          aria-controls="ore-message-company-results"
        />
        {partnerSearch.trim() && <div className="ore-message-company-results" id="ore-message-company-results" role="listbox" aria-label="Matching companies">
          {directoryLoading ? <div className="ore-message-company-empty">Loading companies…</div> : matchingPartnerOptions.length ? matchingPartnerOptions.map((company) => (
            <button type="button" role="option" aria-selected={partnerId === company.id} key={company.id}
              className={partnerId === company.id ? "ore-message-company-option selected" : "ore-message-company-option"}
              onClick={() => { setPartnerId(company.id); setPartnerSearch(label(company)); }}>
              <strong>{label(company)}</strong>
              <span>{[company.business_type?.replaceAll("_", " "), company.city].filter(Boolean).join(" · ")}</span>
            </button>
          )) : <div className="ore-message-company-empty">No matching companies found. Try another name or company type.</div>}
        </div>}
      </label>
      <button className="btn btn-primary btn-small" disabled={starting || !partnerId}><MessageSquare size={14}/>{starting ? "Opening…" : "Open conversation"}</button>
    </form>}
    <div className="ore-chat-layout"><aside className="ore-chat-list">
      <div className="ore-chat-list-heading"><strong>{folder === "inbox" ? "All conversations" : folder[0].toUpperCase() + folder.slice(1)}</strong><span>{visibleConversations.length}</span></div>
      <label className="ore-chat-search"><Search size={15}/><input value={conversationSearch} onChange={(e) => setConversationSearch(e.target.value)} placeholder="Search conversations…" aria-label="Search conversations"/></label>
      {visibleConversations.length === 0 ? <p className="muted">{folder==="archived"?"No archived conversations.":"Nothing in this folder yet."}</p> : visibleConversations.map((c) => {
        const otherId = c.company_one_id === activeCompany.id ? c.company_two_id : c.company_one_id;
        const count = unread[c.id] || 0;
        return <button type="button" key={c.id} className={selected === c.id ? "ore-chat-item active" : "ore-chat-item"} onClick={() => setSelected(c.id)}>
          <strong>{label(partners[otherId] || companyMap[otherId])}</strong><small>{count > 0 ? `${count} unread message${count === 1 ? "" : "s"}` : "Business conversation"} · {c.id.slice(0, 8)}</small>{count > 0 && <span className="ore-unread-badge">{count}</span>}
          <span className="ore-conversation-actions">
            <span role="button" tabIndex={0} aria-label="Star conversation" onClick={(e)=>{e.stopPropagation();toggleMark(c.id,"starred")}} onKeyDown={(e)=>{if(e.key==="Enter"){e.stopPropagation();toggleMark(c.id,"starred")}}}><Star size={14} fill={folderMarks[c.id]?.starred?"currentColor":"none"}/></span>
            <span role="button" tabIndex={0} aria-label={folderMarks[c.id]?.archived ? "Restore conversation to inbox" : "Archive conversation"} onClick={(e)=>{e.stopPropagation();toggleMark(c.id,"archived");if(selected===c.id)setSelected("")}} onKeyDown={(e)=>{if(e.key==="Enter"){e.stopPropagation();toggleMark(c.id,"archived");if(selected===c.id)setSelected("")}}}><Archive size={14}/></span>
          </span>
        </button>;
      })}
    </aside><div className="ore-chat-thread">{!selected ? <div className="ore-chat-empty"><MessageCircle size={30}/><strong>Select a conversation</strong><span>Choose a company from your inbox to view the discussion.</span></div> : <>
      <div className="ore-thread-heading"><div className="ore-thread-avatar">{(label(selectedPartner).trim().charAt(0) || "O").toUpperCase()}</div><div><strong>{label(selectedPartner)}</strong><span>{selectedPartner?.city || "OreConnect business connection"} · Company conversation</span></div><span className="ore-thread-secure">BUSINESS CHAT</span></div>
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
