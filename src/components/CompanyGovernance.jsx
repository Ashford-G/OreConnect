import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ArrowDownToLine, BadgeCheck, FileCheck2, FileText, History, ShieldCheck, UploadCloud, CreditCard, RefreshCw } from 'lucide-react';
import './company-governance.css';

const DOC_TYPES = [['identity','Director / representative identity'],['company_registration','Company registration certificate'],['mining_licence','Mining licence / permit'],['tax_clearance','Tax clearance certificate'],['professional_certificate','Professional certificate'],['laboratory_accreditation','Laboratory accreditation'],['insurance','Insurance certificate'],['other','Other supporting document']];
const COMPANY_STATUSES = [['','Do not change company status'],['verified','Verified'],['pending','Pending'],['rejected','Rejected'],['suspended','Suspended'],['unverified','Unverified']];
const fileExt = (file) => ({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[file?.type] || 'pdf');
const companyName = (company) => company?.trading_name || company?.legal_name || 'Company';
const readable = (value) => String(value || '').replaceAll('_',' ');
const today = () => { const now = new Date(); return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10); };

export default function CompanyGovernance({ company, session, onNotice, onRefreshCompanies }) {
 const [tab,setTab]=useState('verification'),[documents,setDocuments]=useState([]),[activity,setActivity]=useState([]),[adminDocuments,setAdminDocuments]=useState([]),[adminPayments,setAdminPayments]=useState([]),[payments,setPayments]=useState([]),[isAdmin,setIsAdmin]=useState(false);
 const [documentType,setDocumentType]=useState('company_registration'),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[notes,setNotes]=useState({}),[expiryDates,setExpiryDates]=useState({}),[companyStatuses,setCompanyStatuses]=useState({}),[phone,setPhone]=useState('');
 const canManage=['owner','admin','manager'].includes(company?.member_role);
 const latestPayment=payments[0]||null, paid=payments.some(p=>p.status==='paid');
 const load=useCallback(async()=>{
  if(!session?.user?.id)return;
  const ar=await supabase.rpc('is_platform_admin'),admin=!ar.error&&ar.data===true;setIsAdmin(admin);
  if(company?.id&&(canManage||admin)){
   const [d,a,p]=await Promise.all([
    supabase.from('verification_documents').select('id,company_id,uploaded_by,document_type,storage_path,status,reviewer_note,expires_at,created_at,reviewed_at').eq('company_id',company.id).order('created_at',{ascending:false}),
    supabase.rpc('list_company_audit_events',{p_company_id:company.id}),
    supabase.from('verification_payment_attempts').select('id,amount,currency,status,provider_reference,created_at,paid_at').eq('company_id',company.id).order('created_at',{ascending:false}).limit(10)
   ]);
   if(d.error)onNotice?.('error',d.error.message);else setDocuments(d.data||[]);
   if(a.error)onNotice?.('error',a.error.message);else setActivity(a.data||[]);
   if(p.error)onNotice?.('error',p.error.message);else setPayments(p.data||[]);
  }else{setDocuments([]);setActivity([]);setPayments([]);}
  if(admin){
   const [d,p]=await Promise.all([
    supabase.from('verification_documents').select('id,company_id,uploaded_by,document_type,storage_path,status,reviewer_note,expires_at,created_at,companies(legal_name,trading_name,city)').eq('status','pending').order('created_at',{ascending:true}).limit(100),
    supabase.from('verification_payment_attempts').select('id,company_id,amount,currency,status,customer_msisdn,provider_reference,created_at,paid_at,companies(legal_name,trading_name)').order('created_at',{ascending:false}).limit(100)
   ]);
   if(d.error)onNotice?.('error',d.error.message);else setAdminDocuments(d.data||[]);
   if(p.error)onNotice?.('error',p.error.message);else setAdminPayments(p.data||[]);
  }else{setAdminDocuments([]);setAdminPayments([]);}
 },[company?.id,company?.member_role,session?.user?.id]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(isAdmin&&!company)setTab('admin');},[isAdmin,company?.id]);
 const uploadDocument=async(e)=>{
  e.preventDefault();if(!company?.id||!file)return;
  if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||file.size>10*1024*1024)return onNotice?.('error','Choose a PDF, JPG or PNG file under 10 MB.');
  setBusy(true);const path=`${session.user.id}/${company.id}/${crypto.randomUUID()}.${fileExt(file)}`;
  const up=await supabase.storage.from('verification-documents').upload(path,file,{upsert:false,contentType:file.type,cacheControl:'3600'});
  if(up.error){setBusy(false);return onNotice?.('error',up.error.message);}
  const ins=await supabase.from('verification_documents').insert({company_id:company.id,uploaded_by:session.user.id,document_type:documentType,storage_path:path,status:'pending'});
  if(ins.error){await supabase.storage.from('verification-documents').remove([path]);setBusy(false);return onNotice?.('error',ins.error.message);}
  setFile(null);setBusy(false);onNotice?.('success','Verification document uploaded securely.');load();
 };
 const startPayment=async(e)=>{
  e.preventDefault();if(!company?.id||!phone.trim())return onNotice?.('error','Enter the EcoCash number to receive the payment prompt.');
  setBusy(true);
  try{const {data,error}=await supabase.functions.invoke('verification-create-payment',{body:{companyId:company.id,phone:phone.trim()}});if(error)throw error;if(data?.error)throw new Error(data.error);onNotice?.('success',data.status==='paid'?'The $15 verification fee is confirmed.':'EcoCash prompt sent. Approve exactly $15 on your phone, then check status.');await load();}
  catch(e2){onNotice?.('error',e2.message||'Could not start verification payment.');}finally{setBusy(false);}
 };
 const checkPayment=async()=>{
  if(!latestPayment?.id)return;setBusy(true);
  try{const {data,error}=await supabase.functions.invoke('verification-check-payment',{body:{attemptId:latestPayment.id}});if(error)throw error;if(data?.error)throw new Error(data.error);onNotice?.(data.status==='paid'?'success':'info',data.status==='paid'?'The $15 verification fee is confirmed.':data.status==='failed'?'EcoCash did not complete the payment. You can try again.':'Payment is still pending.');await load();}
  catch(e){onNotice?.('error',e.message||'Could not check payment.');}finally{setBusy(false);}
 };
 const submitForReview=async()=>{if(!company?.id)return;if(!paid)return onNotice?.('error','Pay the one-time $15 verification fee before submitting your documents.');setBusy(true);const {error}=await supabase.rpc('submit_company_verification',{p_company_id:company.id});setBusy(false);if(error)return onNotice?.('error',error.message);onNotice?.('success','Company verification submitted for review.');await Promise.all([load(),onRefreshCompanies?.()]);};
 const openDocument=async(path)=>{const {data,error}=await supabase.storage.from('verification-documents').createSignedUrl(path,60);if(error)return onNotice?.('error',error.message);window.open(data.signedUrl,'_blank','noopener,noreferrer');};
 const reviewDocument=async(doc,status)=>{setBusy(true);const {error}=await supabase.rpc('review_company_verification_document',{p_document_id:doc.id,p_status:status,p_reviewer_note:notes[doc.id]||null,p_expires_at:expiryDates[doc.id]||null,p_company_status:companyStatuses[doc.id]||null});setBusy(false);if(error)return onNotice?.('error',error.message);onNotice?.('success',`Document ${status}.`);load();};
 const isExpired=(doc)=>doc.expires_at&&doc.expires_at<today();
 const isNearExpiry=(doc)=>doc.expires_at&&doc.expires_at>=today()&&(new Date(`${doc.expires_at}T00:00:00`)-new Date(`${today()}T00:00:00`))/86400000<=30;
 const companyPending=documents.some(doc=>doc.status==='pending');
 return <section className="cg-shell"><style>{`.cg-payment-card{display:grid;gap:12px;padding:16px;margin:15px 0;border:1px solid #e2e8df;border-radius:11px;background:#fbfcfa}.cg-payment-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.cg-payment-head strong{display:flex;align-items:center;gap:8px;color:#35463a;font-size:13px}.cg-payment-head p,.cg-payment-meta{display:block;margin:5px 0 0;color:#78847b;font-size:11px}.cg-payment-form{display:flex;align-items:end;gap:10px;flex-wrap:wrap}.cg-payment-form label{display:grid;gap:6px;min-width:190px;flex:1;color:#627066;font-size:11px;font-weight:650}.cg-payment-form input{width:100%;border:1px solid #dfe5dc;border-radius:8px;background:#fff;padding:10px 11px;color:#2c3b31;font:inherit;font-size:12px}.cg-paid-note{margin:0;color:#416b4b;font-size:12px}.cg-admin-subtitle{margin:22px 0 10px;color:#46564a;font-size:12px}.cg-admin-payments{display:grid;gap:8px}.cg-admin-payments article{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid #e7ece5;border-radius:9px}.cg-admin-payments article>div{display:grid;gap:4px;min-width:0}.cg-admin-payments strong{font-size:12px;color:#35463a}.cg-admin-payments span,.cg-admin-payments small{font-size:10px;color:#78847a}@media(max-width:720px){.cg-payment-form{align-items:stretch;flex-direction:column}.cg-payment-form label{min-width:0}.cg-admin-payments article{align-items:flex-start;flex-direction:column}}`}</style>
  <div className="cg-tabs"><button className={tab==='verification'?'active':''} onClick={()=>setTab('verification')}><FileCheck2 size={16}/> Verification</button>{company&&canManage&&<button className={tab==='activity'?'active':''} onClick={()=>setTab('activity')}><History size={16}/> Activity log</button>}{isAdmin&&<button className={tab==='admin'?'active':''} onClick={()=>setTab('admin')}><ShieldCheck size={16}/> Admin review <span>{adminDocuments.length}</span></button>}</div>
  {tab==='verification'&&company&&canManage&&<div className="cg-content">
   <div className="cg-heading"><div><span className="eyebrow">TRUST & COMPLIANCE</span><h3>Company verification</h3><p>Upload current supporting documents. Your files are private and visible only to authorised company members and OreConnect reviewers.</p></div><span className={`cg-status ${company.verification_status||'unverified'}`}>{readable(company.verification_status||'unverified')}</span></div>
   <div className="cg-step-note"><BadgeCheck size={18}/><div><strong>How verification works</strong><p>Pay the one-time $15 USD fee, upload relevant documents, then submit them for review. Your company is verified only after the OreConnect team approves the documents.</p></div></div>
   <div className="cg-payment-card"><div className="cg-payment-head"><div><strong><CreditCard size={17}/> One-time verification fee</strong><p>USD $15.00 per company · EcoCash</p></div><span className={`cg-status ${paid?'approved':latestPayment?.status||'unverified'}`}>{paid?'paid':readable(latestPayment?.status||'not paid')}</span></div>
    {!paid&&<form className="cg-payment-form" onSubmit={startPayment}><label>EcoCash number<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="077… or 26377…" required/></label><button className="cg-btn primary" disabled={busy}>{busy?'Please wait…':'Pay $15 with EcoCash'}</button></form>}
    {latestPayment?.status==='pending'&&!paid&&<button className="cg-btn" disabled={busy} onClick={checkPayment}><RefreshCw size={14}/> Check payment status</button>}
    {paid&&<p className="cg-paid-note">Your $15 payment is confirmed. You can now submit your documents for review.</p>}
    {latestPayment&&<small className="cg-payment-meta">Latest payment: {readable(latestPayment.status)} · {new Date(latestPayment.created_at).toLocaleString()}{latestPayment.provider_reference?` · Ref ${latestPayment.provider_reference}`:''}</small>}
   </div>
   <form className="cg-upload" onSubmit={uploadDocument}><label>Document type<select value={documentType} onChange={e=>setDocumentType(e.target.value)}>{DOC_TYPES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="cg-file"><UploadCloud size={18}/><span>{file?file.name:'Choose PDF, JPG or PNG (max 10 MB)'}</span><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><button className="cg-btn primary" disabled={busy||!file}>{busy?'Uploading…':'Upload document'}</button></form>
   <div className="cg-doc-list">{documents.length?documents.map(doc=><article className="cg-doc" key={doc.id}><div className="cg-doc-icon"><FileText size={19}/></div><div className="cg-doc-info"><strong>{DOC_TYPES.find(([v])=>v===doc.document_type)?.[1]||readable(doc.document_type)}</strong><span>Uploaded {new Date(doc.created_at).toLocaleDateString()} · {readable(doc.status)}</span>{doc.reviewer_note&&<p>Reviewer note: {doc.reviewer_note}</p>}{doc.expires_at&&<small className={isExpired(doc)?'danger':isNearExpiry(doc)?'warning':''}>{isExpired(doc)?'Expired':isNearExpiry(doc)?'Expires soon':'Expires'} · {doc.expires_at}</small>}{isExpired(doc)&&<small className="danger">Please upload a current replacement document.</small>}</div><div className="cg-doc-actions"><span className={`cg-status ${isExpired(doc)?'expired':doc.status}`}>{isExpired(doc)?'expired':readable(doc.status)}</span><button className="cg-btn" onClick={()=>openDocument(doc.storage_path)}><ArrowDownToLine size={14}/> View</button></div></article>):<div className="cg-empty"><FileCheck2 size={22}/><span>No verification documents uploaded yet.</span></div>}</div>
   <div className="cg-submit-row"><span>{!paid?'Pay the $15 fee before submitting documents.':companyPending?'Payment confirmed. Your pending documents are ready to submit.':'Pay and upload at least one document before submitting.'}</span><button className="cg-btn primary" disabled={busy||!paid||!companyPending} onClick={submitForReview}>Submit for review</button></div>
  </div>}
  {tab==='verification'&&company&&!canManage&&!isAdmin&&<div className="cg-content"><div className="cg-empty">Only company owners, admins and managers can access verification documents.</div></div>}
  {tab==='verification'&&company&&!canManage&&isAdmin&&<div className="cg-content"><div className="cg-empty">You have platform administrator access. Use the Admin review tab to review company submissions.</div></div>}
  {tab==='verification'&&!company&&!isAdmin&&<div className="cg-content"><div className="cg-empty">Join or create a company workspace to manage verification documents.</div></div>}
  {tab==='activity'&&company&&canManage&&<div className="cg-content"><div className="cg-heading"><div><span className="eyebrow">ACCOUNTABILITY</span><h3>Company activity</h3><p>Recent company changes recorded by OreConnect. Sensitive message bodies and document contents are not included.</p></div><span className="cg-count">{activity.length} events</span></div>{activity.length?<div className="cg-activity">{activity.map(event=><article key={event.id}><div className="cg-activity-dot"/><div className="cg-activity-main"><strong>{readable(event.action)} · {readable(event.entity_type)}</strong><span>{event.actor_name||'Company member'} · {new Date(event.created_at).toLocaleString()}</span>{event.metadata&&Object.keys(event.metadata).length>0&&<small>{Object.entries(event.metadata).map(([k,v])=>`${readable(k)}: ${String(v)}`).join(' · ')}</small>}</div></article>)}</div>:<div className="cg-empty"><History size={22}/><span>No activity has been recorded yet.</span></div>}</div>}
  {tab==='admin'&&isAdmin&&<div className="cg-content"><div className="cg-heading"><div><span className="eyebrow">ORECONNECT ADMINISTRATION</span><h3>Verification review queue</h3><p>Review company documents and monitor one-time verification fee payments.</p></div><span className="cg-count">{adminDocuments.length} documents · {adminPayments.filter(p=>p.status==='paid').length} paid</span></div>
   <h4 className="cg-admin-subtitle">Verification fee payments</h4>{adminPayments.length?<div className="cg-admin-payments">{adminPayments.map(p=><article key={p.id}><div><strong>{companyName(p.companies)}</strong><span>{p.customer_msisdn} · {new Date(p.created_at).toLocaleString()}</span><small>{p.provider_reference?`Reference: ${p.provider_reference}`:'No provider reference yet'}</small></div><b className={`cg-status ${p.status}`}>${Number(p.amount).toFixed(2)} · {readable(p.status)}</b></article>)}</div>:<div className="cg-empty">No verification fee payments recorded.</div>}
   <h4 className="cg-admin-subtitle">Pending document reviews</h4>{adminDocuments.length?adminDocuments.map(doc=><article className="cg-admin-doc" key={doc.id}><div className="cg-admin-doc-head"><div><strong>{companyName(doc.companies)}</strong><span>{DOC_TYPES.find(([v])=>v===doc.document_type)?.[1]||readable(doc.document_type)} · Submitted {new Date(doc.created_at).toLocaleDateString()}</span></div><button className="cg-btn" onClick={()=>openDocument(doc.storage_path)}><ArrowDownToLine size={14}/> Open file</button></div><label>Reviewer note<textarea rows="2" maxLength="2000" value={notes[doc.id]||''} onChange={e=>setNotes(c=>({...c,[doc.id]:e.target.value}))} placeholder="Explain the decision or what needs correction…"/></label><div className="cg-review-fields"><label>Document expiry (optional)<input type="date" value={expiryDates[doc.id]||''} onChange={e=>setExpiryDates(c=>({...c,[doc.id]:e.target.value}))}/></label><label>Company verification status<select value={companyStatuses[doc.id]||''} onChange={e=>setCompanyStatuses(c=>({...c,[doc.id]:e.target.value}))}>{COMPANY_STATUSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div><div className="cg-review-actions"><button className="cg-btn danger" disabled={busy} onClick={()=>reviewDocument(doc,'rejected')}>Reject document</button><button className="cg-btn primary" disabled={busy} onClick={()=>reviewDocument(doc,'approved')}>Approve document</button></div></article>):<div className="cg-empty"><BadgeCheck size={22}/><span>No pending verification documents.</span></div>}</div>}
 </section>;
}
