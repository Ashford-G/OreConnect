import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ArrowDownToLine, BadgeCheck, FileCheck2, FileText, History, ShieldCheck, UploadCloud } from 'lucide-react';
import './company-governance.css';

const DOC_TYPES = [
  ['identity', 'Director / representative identity'],
  ['company_registration', 'Company registration certificate'],
  ['mining_licence', 'Mining licence / permit'],
  ['tax_clearance', 'Tax clearance certificate'],
  ['professional_certificate', 'Professional certificate'],
  ['laboratory_accreditation', 'Laboratory accreditation'],
  ['insurance', 'Insurance certificate'],
  ['other', 'Other supporting document'],
];
const COMPANY_STATUSES = [['', 'Do not change company status'], ['verified', 'Verified'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['suspended', 'Suspended'], ['unverified', 'Unverified']];
const fileExt = (file) => ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[file?.type] || 'pdf');
const companyName = (company) => company?.trading_name || company?.legal_name || 'Company';
const readable = (value) => String(value || '').replaceAll('_', ' ');
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export default function CompanyGovernance({ company, session, onNotice, onRefreshCompanies }) {
  const [tab, setTab] = useState('verification');
  const [documents, setDocuments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [adminDocuments, setAdminDocuments] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [documentType, setDocumentType] = useState('company_registration');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState({});
  const [expiryDates, setExpiryDates] = useState({});
  const [companyStatuses, setCompanyStatuses] = useState({});
  const canManage = ['owner', 'admin', 'manager'].includes(company?.member_role);

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    const adminResult = await supabase.rpc('is_platform_admin');
    const admin = !adminResult.error && adminResult.data === true;
    setIsAdmin(admin);

    if (company?.id && (canManage || admin)) {
      const [documentsResult, activityResult] = await Promise.all([
        supabase.from('verification_documents')
          .select('id,company_id,uploaded_by,document_type,storage_path,status,reviewer_note,expires_at,created_at,reviewed_at')
          .eq('company_id', company.id).order('created_at', { ascending: false }),
        supabase.rpc('list_company_audit_events', { p_company_id: company.id }),
      ]);
      if (documentsResult.error) onNotice?.('error', documentsResult.error.message);
      else setDocuments(documentsResult.data || []);
      if (activityResult.error) onNotice?.('error', activityResult.error.message);
      else setActivity(activityResult.data || []);
    } else {
      setDocuments([]);
      setActivity([]);
    }

    if (admin) {
      const { data, error } = await supabase.from('verification_documents')
        .select('id,company_id,uploaded_by,document_type,storage_path,status,reviewer_note,expires_at,created_at,companies(legal_name,trading_name,city)')
        .eq('status', 'pending').order('created_at', { ascending: true }).limit(100);
      if (error) onNotice?.('error', error.message);
      else setAdminDocuments(data || []);
    } else {
      setAdminDocuments([]);
    }
  // onNotice is a render-time wrapper in the parent; keeping it out of the data-load
  // dependencies prevents a refresh loop when the parent rerenders.
  }, [company?.id, company?.member_role, session?.user?.id, canManage]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (isAdmin && !company) setTab('admin'); }, [isAdmin, company?.id]);

  const uploadDocument = async (event) => {
    event.preventDefault();
    if (!company?.id || !file) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      return onNotice?.('error', 'Choose a PDF, JPG or PNG file under 10 MB.');
    }
    setBusy(true);
    const path = `${session.user.id}/${company.id}/${crypto.randomUUID()}.${fileExt(file)}`;
    const upload = await supabase.storage.from('verification-documents').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
    if (upload.error) {
      setBusy(false);
      return onNotice?.('error', upload.error.message);
    }
    const insert = await supabase.from('verification_documents').insert({
      company_id: company.id, uploaded_by: session.user.id, document_type: documentType, storage_path: path, status: 'pending',
    });
    if (insert.error) {
      await supabase.storage.from('verification-documents').remove([path]);
      setBusy(false);
      return onNotice?.('error', insert.error.message);
    }
    setFile(null);
    setBusy(false);
    onNotice?.('success', 'Verification document uploaded securely. Standard company verification is free.');
    await load();
  };

  const submitForReview = async () => {
    if (!company?.id) return;
    if (!companyPending) return onNotice?.('error', 'Upload at least one document before submitting.');
    setBusy(true);
    const { error } = await supabase.rpc('submit_company_verification', { p_company_id: company.id });
    setBusy(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', 'Company verification submitted for review. No verification fee is required.');
    await Promise.all([load(), onRefreshCompanies?.()]);
  };

  const openDocument = async (path) => {
    const { data, error } = await supabase.storage.from('verification-documents').createSignedUrl(path, 60);
    if (error) return onNotice?.('error', error.message);
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const reviewDocument = async (document, status) => {
    setBusy(true);
    const { error } = await supabase.rpc('review_company_verification_document', {
      p_document_id: document.id,
      p_status: status,
      p_reviewer_note: notes[document.id] || null,
      p_expires_at: expiryDates[document.id] || null,
      p_company_status: companyStatuses[document.id] || null,
    });
    setBusy(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', `Document ${status}.`);
    await load();
    await onRefreshCompanies?.();
  };

  const isExpired = (document) => document.expires_at && document.expires_at < today();
  const isNearExpiry = (document) => document.expires_at && document.expires_at >= today() && (new Date(`${document.expires_at}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000 <= 30;
  const companyPending = documents.some((document) => document.status === 'pending');

  return (
    <section className="cg-shell">
      <div className="cg-tabs">
        <button className={tab === 'verification' ? 'active' : ''} onClick={() => setTab('verification')}><FileCheck2 size={16}/> Verification</button>
        {company && canManage && <button className={tab === 'activity' ? 'active' : ''} onClick={() => setTab('activity')}><History size={16}/> Activity log</button>}
        {isAdmin && <button className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}><ShieldCheck size={16}/> Admin review <span>{adminDocuments.length}</span></button>}
      </div>

      {tab === 'verification' && company && canManage && <div className="cg-content">
        <div className="cg-heading">
          <div><span className="eyebrow">TRUST & COMPLIANCE</span><h3>Company verification</h3><p>Upload current supporting documents. Your files are private and visible only to authorised company members and OreConnect reviewers.</p></div>
          <span className={`cg-status ${company.verification_status || 'unverified'}`}>{readable(company.verification_status || 'unverified')}</span>
        </div>
        <div className="cg-step-note cg-free-verification-note"><BadgeCheck size={18}/><div><strong>Standard company verification is free</strong><p>Submit your company registration and relevant supporting documents. OreConnect reviews the evidence before awarding a verified badge. Payment does not guarantee approval, and no verification fee is charged.</p></div></div>
        <form className="cg-upload" onSubmit={uploadDocument}>
          <label>Document type<select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>{DOC_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="cg-file"><UploadCloud size={18}/><span>{file ? file.name : 'Choose PDF, JPG or PNG (max 10 MB)'}</span><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] || null)}/></label>
          <button className="cg-btn primary" disabled={busy || !file}>{busy ? 'Uploading…' : 'Upload document'}</button>
        </form>
        <div className="cg-doc-list">{documents.length ? documents.map((document) => <article className="cg-doc" key={document.id}>
          <div className="cg-doc-icon"><FileText size={19}/></div>
          <div className="cg-doc-info"><strong>{DOC_TYPES.find(([value]) => value === document.document_type)?.[1] || readable(document.document_type)}</strong><span>Uploaded {new Date(document.created_at).toLocaleDateString()} · {readable(document.status)}</span>
            {document.reviewer_note && <p>Reviewer note: {document.reviewer_note}</p>}
            {document.expires_at && <small className={isExpired(document) ? 'danger' : isNearExpiry(document) ? 'warning' : ''}>{isExpired(document) ? 'Expired' : isNearExpiry(document) ? 'Expires soon' : 'Expires'} · {document.expires_at}</small>}
            {isExpired(document) && <small className="danger">Please upload a current replacement document.</small>}
          </div>
          <div className="cg-doc-actions"><span className={`cg-status ${isExpired(document) ? 'expired' : document.status}`}>{isExpired(document) ? 'expired' : readable(document.status)}</span><button className="cg-btn" onClick={() => openDocument(document.storage_path)}><ArrowDownToLine size={14}/> View</button></div>
        </article>) : <div className="cg-empty"><FileCheck2 size={22}/><span>No verification documents uploaded yet.</span></div>}</div>
        <div className="cg-submit-row"><span>{companyPending ? 'Your pending documents are ready to submit for free review.' : 'Upload at least one supporting document to request verification.'}</span><button className="cg-btn primary" disabled={busy || !companyPending} onClick={submitForReview}>Submit for review</button></div>
      </div>}

      {tab === 'verification' && company && !canManage && !isAdmin && <div className="cg-content"><div className="cg-empty">Only company owners, admins and managers can access verification documents.</div></div>}
      {tab === 'verification' && company && !canManage && isAdmin && <div className="cg-content"><div className="cg-empty">You have platform administrator access. Use the Admin review tab to review company submissions.</div></div>}
      {tab === 'verification' && !company && !isAdmin && <div className="cg-content"><div className="cg-empty">Join or create a company workspace to manage verification documents.</div></div>}

      {tab === 'activity' && company && canManage && <div className="cg-content">
        <div className="cg-heading"><div><span className="eyebrow">ACCOUNTABILITY</span><h3>Company activity</h3><p>Recent company changes recorded by OreConnect. Sensitive message bodies and document contents are not included.</p></div><span className="cg-count">{activity.length} events</span></div>
        {activity.length ? <div className="cg-activity">{activity.map((event) => <article key={event.id}><div className="cg-activity-dot"/><div className="cg-activity-main"><strong>{readable(event.action)} · {readable(event.entity_type)}</strong><span>{event.actor_name || 'Company member'} · {new Date(event.created_at).toLocaleString()}</span>{event.metadata && Object.keys(event.metadata).length > 0 && <small>{Object.entries(event.metadata).map(([key, value]) => `${readable(key)}: ${String(value)}`).join(' · ')}</small>}</div></article>)}</div> : <div className="cg-empty"><History size={22}/><span>No activity has been recorded yet.</span></div>}
      </div>}

      {tab === 'admin' && isAdmin && <div className="cg-content">
        <div className="cg-heading"><div><span className="eyebrow">ORECONNECT ADMINISTRATION</span><h3>Verification review queue</h3><p>Review company documents and supporting evidence. Standard company verification is free; approval is based on the evidence reviewed.</p></div><span className="cg-count">{adminDocuments.length} pending documents</span></div>
        {adminDocuments.length ? adminDocuments.map((document) => <article className="cg-admin-doc" key={document.id}>
          <div className="cg-admin-doc-head"><div><strong>{companyName(document.companies)}</strong><span>{DOC_TYPES.find(([value]) => value === document.document_type)?.[1] || readable(document.document_type)} · Submitted {new Date(document.created_at).toLocaleDateString()}</span></div><button className="cg-btn" onClick={() => openDocument(document.storage_path)}><ArrowDownToLine size={14}/> Open file</button></div>
          <label>Reviewer note<textarea rows="2" maxLength="2000" value={notes[document.id] || ''} onChange={(event) => setNotes((current) => ({ ...current, [document.id]: event.target.value }))} placeholder="Explain the decision or what needs correcting…"/></label>
          <div className="cg-review-fields"><label>Document expiry (optional)<input type="date" value={expiryDates[document.id] || ''} onChange={(event) => setExpiryDates((current) => ({ ...current, [document.id]: event.target.value }))}/></label><label>Company verification status<select value={companyStatuses[document.id] || ''} onChange={(event) => setCompanyStatuses((current) => ({ ...current, [document.id]: event.target.value }))}>{COMPANY_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
          <div className="cg-review-actions"><button className="cg-btn danger" disabled={busy} onClick={() => reviewDocument(document, 'rejected')}>Reject document</button><button className="cg-btn primary" disabled={busy} onClick={() => reviewDocument(document, 'approved')}>Approve document</button></div>
        </article>) : <div className="cg-empty"><BadgeCheck size={22}/><span>No pending verification documents.</span></div>}
      </div>}
    </section>
  );
}
