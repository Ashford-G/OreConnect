import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AlertTriangle,ArrowDownLeft,ArrowDownToLine,ArrowUpRight,BriefcaseBusiness,ChevronRight,Clock3,ExternalLink,FileSpreadsheet,FileText,Paperclip,Pencil,Plus,Search,Trash2,Upload,Wallet,X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {supabase} from '../lib/supabase';
import './dealbook.css';
const today=()=>new Date().toISOString().slice(0,10);
const money=(n,c='USD')=>new Intl.NumberFormat('en-US',{style:'currency',currency:c,maximumFractionDigits:2}).format(Number(n||0));
const ENTRY_TYPES={invoice:{label:'Invoice',Icon:FileText},payment:{label:'Payment received',Icon:ArrowDownLeft},expense:{label:'Expense',Icon:ArrowUpRight}};
const blank=()=>({title:'',reference_code:'',counterparty_name:'',source_type:'external',source_order_id:'',description:'',deal_date:today(),expected_close_date:'',currency:'USD',deal_value:'',status:'in_progress'});
export default function Dealbook({activeCompany,session,onNotice}){
 const [deals,setDeals]=useState([]),[orders,setOrders]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[search,setSearch]=useState(''),[status,setStatus]=useState('all'),[source,setSource]=useState('all'),[form,setForm]=useState(null),[editingId,setEditingId]=useState(null),[selected,setSelected]=useState(null),[entry,setEntry]=useState(null),[editingTransaction,setEditingTransaction]=useState(null),[attachmentBusy,setAttachmentBusy]=useState(false),[pendingMetricAction,setPendingMetricAction]=useState(null),[confirm,setConfirm]=useState(null),[confirmBusy,setConfirmBusy]=useState(false);
 const closeDeal=()=>{setSelected(null);setEntry(null);setEditingTransaction(null);};
 const noticeRef=useRef(onNotice);
 useEffect(()=>{noticeRef.current=onNotice;},[onNotice]);
 const role=activeCompany?.member_role,canDeal=['owner','admin','manager','sales'].includes(role),canMoney=['owner','admin','manager','finance','sales'].includes(role);
 const load=useCallback(async()=>{if(!activeCompany?.id){setDeals([]);setLoading(false);return;}setLoading(true);const [d,o]=await Promise.all([supabase.from('dealbook_deals').select('*,dealbook_transactions(*),dealbook_attachments(*)').eq('company_id',activeCompany.id).order('deal_date',{ascending:false}),supabase.from('orders').select('id,amount,currency,status,created_at,rfqs(title),buyer_company_id,supplier_company_id').or(`buyer_company_id.eq.${activeCompany.id},supplier_company_id.eq.${activeCompany.id}`).order('created_at',{ascending:false}).limit(100)]);if(d.error)noticeRef.current?.('error',d.error.message);else setDeals(d.data||[]);setOrders(o.data||[]);setLoading(false);},[activeCompany?.id]);
 useEffect(()=>{load();},[load]);
 const rows=useMemo(()=>deals.map(d=>{const t=d.dealbook_transactions||[],sum=k=>t.filter(x=>x.transaction_type===k).reduce((s,x)=>s+Number(x.amount),0),invoiced=sum('invoice'),received=sum('payment'),expenses=sum('expense');return {...d,invoiced,received,expenses,outstanding:Math.max(0,invoiced-received)};}),[deals]);
 const totals=rows.filter(d=>d.currency==='USD').reduce((a,d)=>(a.value+=+d.deal_value,a.received+=d.received,a.outstanding+=d.outstanding,a.expenses+=d.expenses,a),{value:0,received:0,outstanding:0,expenses:0});
 const startMetricAction=type=>{if(type==='value'){if(!canDeal)return onNotice?.('error','You do not have permission to add deals.');setEditingId(null);setForm(blank());return;}if(!canMoney)return onNotice?.('error','You do not have permission to record financial entries.');if(!rows.length)return onNotice?.('error','Add a deal first, then record its invoice, payment or expense.');setPendingMetricAction(type);};
 const chooseMetricDeal=deal=>{const type=pendingMetricAction;setPendingMetricAction(null);setSelected(deal);setEditingTransaction(null);setEntry({type,amount:'',date:today(),due:'',reference:'',notes:''});};
 const shown=rows.filter(d=>(!search||[d.title,d.reference_code,d.counterparty_name].some(x=>String(x||'').toLowerCase().includes(search.toLowerCase())))&&(status==='all'||d.status===status)&&(source==='all'||d.source_type===source));
 const save=async e=>{e.preventDefault();if(!activeCompany?.id||!session?.user?.id)return onNotice?.('error','Your company session has expired. Please sign in again.');const dealValue=Number(form.deal_value);if(!Number.isFinite(dealValue)||dealValue<0)return onNotice?.('error','Enter a valid deal value.');setSaving(true);try{const payload={...form,reference_code:form.reference_code.trim()||('DL-'+Date.now().toString().slice(-8)),deal_value:dealValue,expected_close_date:form.expected_close_date||null,source_order_id:form.source_type==='oreconnect'?form.source_order_id:null};const result=editingId?await supabase.from('dealbook_deals').update(payload).eq('id',editingId).eq('company_id',activeCompany.id).select('id').single():await supabase.from('dealbook_deals').insert({...payload,company_id:activeCompany.id,created_by:session.user.id}).select('id').single();if(result.error)throw result.error;if(!result.data?.id)throw new Error('The deal was not saved. Please check your company permissions and try again.');setForm(null);setEditingId(null);onNotice?.('success',editingId?'Deal updated.':'Deal saved.');await load();}catch(error){onNotice?.('error',error?.message||'Could not save this deal. Please try again.');}finally{setSaving(false);}};
 const saveEntry=async e=>{e.preventDefault();if(!activeCompany?.id||!session?.user?.id||!selected?.id)return onNotice?.('error','Your company or deal selection is missing. Close this form, reopen the deal and try again.');const amount=Number(entry.amount);if(!Number.isFinite(amount)||amount<=0)return onNotice?.('error','Enter an amount greater than zero.');if(!['invoice','payment','expense'].includes(entry.type))return onNotice?.('error','Choose a valid financial entry type.');if(!entry.date)return onNotice?.('error','Choose the transaction date.');setSaving(true);try{const payload={deal_id:selected.id,company_id:activeCompany.id,transaction_type:entry.type,amount,currency:selected.currency,transaction_date:entry.date,due_date:entry.type==='invoice'?entry.due||null:null,reference:entry.reference?.trim()||null,notes:entry.notes?.trim()||null};const result=editingTransaction?await supabase.from('dealbook_transactions').update(payload).eq('id',editingTransaction.id).eq('company_id',activeCompany.id).select('id').single():await supabase.from('dealbook_transactions').insert({...payload,created_by:session.user.id}).select('id').single();if(result.error)throw result.error;if(!result.data?.id)throw new Error('The financial entry was not saved. Check your company permissions and try again.');setEntry(null);setEditingTransaction(null);setSelected(null);onNotice?.('success',editingTransaction?'Financial entry updated.':'Financial entry saved.');await load();}catch(error){onNotice?.('error',error?.message||'Could not save this financial entry. Please try again.');}finally{setSaving(false);}};
 const uploadAttachment=async(file)=>{if(!file||!selected)return;if(file.size>10*1024*1024)return onNotice?.('error','Files must be 10 MB or smaller.');if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))return onNotice?.('error','Upload a PDF, JPEG, PNG or WebP file.');setAttachmentBusy(true);const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const path=activeCompany.id+'/'+selected.id+'/'+session.user.id+'/'+crypto.randomUUID()+'-'+safe;const up=await supabase.storage.from('dealbook-documents').upload(path,file,{contentType:file.type,upsert:false});if(up.error){setAttachmentBusy(false);return onNotice?.('error',up.error.message);}const meta=await supabase.from('dealbook_attachments').insert({company_id:activeCompany.id,deal_id:selected.id,storage_path:path,file_name:file.name,mime_type:file.type,size_bytes:file.size,uploaded_by:session.user.id});if(meta.error){await supabase.storage.from('dealbook-documents').remove([path]);setAttachmentBusy(false);return onNotice?.('error',meta.error.message);}setAttachmentBusy(false);onNotice?.('success','Attachment uploaded.');await load();const refreshed=await supabase.from('dealbook_deals').select('*,dealbook_transactions(*),dealbook_attachments(*)').eq('id',selected.id).single();if(!refreshed.error)setSelected(refreshed.data);};
 const openAttachment=async(a)=>{const {data,error}=await supabase.storage.from('dealbook-documents').createSignedUrl(a.storage_path,90);if(error)return onNotice?.('error',error.message);window.open(data.signedUrl,'_blank','noopener,noreferrer');};
 const deleteAttachment=async(a)=>{const file=await supabase.storage.from('dealbook-documents').remove([a.storage_path]);if(file.error)return onNotice?.('error',file.error.message);const {error}=await supabase.from('dealbook_attachments').delete().eq('id',a.id);if(error)return onNotice?.('error',error.message);onNotice?.('success','Attachment deleted.');load();setSelected(s=>s&&({...s,dealbook_attachments:(s.dealbook_attachments||[]).filter(x=>x.id!==a.id)}));};
 const printReport=()=>{const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const html='<!doctype html><html><head><title>Dealbook report</title><style>body{font:12px Arial;padding:28px;color:#222}h1{font:28px Georgia}p{color:#666}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border-bottom:1px solid #ddd;text-align:left;padding:9px}th{background:#f5f3ee}@media print{button{display:none}}</style></head><body><h1>Company Dealbook</h1><p>'+esc(activeCompany.name||activeCompany.company_name||'Company')+' · Generated '+new Date().toLocaleString()+'</p><table><thead><tr><th>Reference</th><th>Deal</th><th>Counterparty</th><th>Date</th><th>Value</th><th>Status</th></tr></thead><tbody>'+shown.map(d=>'<tr><td>'+esc(d.reference_code)+'</td><td>'+esc(d.title)+'</td><td>'+esc(d.counterparty_name)+'</td><td>'+esc(d.deal_date)+'</td><td>'+esc(money(d.deal_value,d.currency))+'</td><td>'+esc(d.status)+'</td></tr>').join('')+'</tbody></table><p>Use your browser Print option and choose Save as PDF.</p><script>window.onload=()=>window.print()<\/script></body></html>';const w=window.open('','_blank');if(!w)return onNotice?.('error','Allow pop-ups to create the PDF report.');w.document.write(html);w.document.close();};

 const exportCsv=()=>{const keys=['reference_code','title','counterparty_name','source_type','deal_date','currency','deal_value','invoiced','received','outstanding','expenses','status'],csv=[keys,...shown.map(d=>keys.map(k=>d[k]??''))].map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='oreconnect-dealbook.csv';a.click();URL.revokeObjectURL(url);};
 if(!activeCompany)return <main className="page">Select a company to open its Dealbook.</main>;
 return <main className="page dealbook-page dbk-scope"><header className="dealbook-head"><div><span className="eyebrow">COMPANY FINANCIAL RECORDS</span><h1>Dealbook</h1><p>Record deals made through OreConnect and business agreed elsewhere.</p></div><div className="dealbook-actions"><button className="dbk-btn dbk-btn-ghost" onClick={printReport} disabled={!shown.length}><FileSpreadsheet size={16}/> PDF report</button><button className="dbk-btn dbk-btn-ghost" onClick={exportCsv} disabled={!shown.length}><ArrowDownToLine size={16}/> Export CSV</button>{canDeal&&<button className="dbk-btn dbk-btn-primary" onClick={()=>{setEditingId(null);setForm(blank());}}><Plus size={16}/> Add deal</button>}</div></header>
 <div className="dealbook-metrics">{[[BriefcaseBusiness,'Recorded deal value',totals.value,'value','Add or edit a deal'],[Wallet,'Money received',totals.received,'payment','Record a payment received'],[Clock3,'Outstanding invoices',totals.outstanding,'invoice','Record an invoice'],[FileSpreadsheet,'Recorded expenses',totals.expenses,'expense','Record an expense']].map(([Icon,label,val,action,hint])=><button type="button" className="dealbook-metric dealbook-metric-button" key={label} onClick={()=>startMetricAction(action)} aria-label={`${label}: ${money(val)}. ${hint}`}><Icon size={18}/><small>{label}</small><strong>{money(val)}</strong><span>{hint} · USD records only</span></button>)}</div>
 <div className="dealbook-filters"><label><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search deals or counterparties"/></label><select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><select value={source} onChange={e=>setSource(e.target.value)}><option value="all">All sources</option><option value="oreconnect">OreConnect</option><option value="external">External</option></select></div>
 <div className="dealbook-table-wrap">{loading?<p className="dealbook-empty">Loading deals…</p>:!shown.length?<div className="dealbook-empty"><FileSpreadsheet size={30}/><h2>Your Dealbook starts here</h2><p>Add an OreConnect order or record a deal made outside the marketplace.</p>{canDeal&&<button className="dbk-btn dbk-btn-primary" onClick={()=>{setEditingId(null);setForm(blank());}}><Plus size={16}/> Add first deal</button>}</div>:<table className="dealbook-table"><thead><tr><th>Deal / reference</th><th>Customer / supplier</th><th>Source</th><th>Value</th><th>Received</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>{shown.map(d=><tr key={d.id} onClick={()=>setSelected(d)}><td><b>{d.title}</b><small>{d.reference_code} · {d.deal_date}</small></td><td>{d.counterparty_name}</td><td>{d.source_type==='oreconnect'?'OreConnect':'External'}</td><td>{money(d.deal_value,d.currency)}</td><td>{money(d.received,d.currency)}</td><td>{money(d.outstanding,d.currency)}</td><td><span className={`dealbook-status ${d.status}`}>{d.status.replace('_',' ')}</span></td></tr>)}</tbody></table>}</div>
 {typeof document!=='undefined'&&createPortal(<div className="dbk-layer dbk-scope">
 {pendingMetricAction&&<div className="dbk-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setPendingMetricAction(null);}}>
  <section className="dbk-sheet dbk-sheet-narrow" role="dialog" aria-modal="true" aria-label="Choose a deal">
   <header className="dbk-head">
    <div className="dbk-head-copy"><h2>{pendingMetricAction==='payment'?'Record money received':pendingMetricAction==='invoice'?'Record an invoice':'Record an expense'}</h2><p>Choose the deal this record belongs to.</p></div>
    <button type="button" className="dbk-close" onClick={()=>setPendingMetricAction(null)} aria-label="Close"><X size={18}/></button>
   </header>
   <div className="dbk-body"><div className="dbk-pick-list">{rows.map(d=><button type="button" key={d.id} onClick={()=>chooseMetricDeal(d)}><span className="dbk-row-main"><b>{d.title}</b><small>{d.reference_code} · {d.counterparty_name}</small></span><strong>{money(d.deal_value,d.currency)}</strong><ChevronRight size={16} aria-hidden="true"/></button>)}</div></div>
  </section>
 </div>}

 {form&&<div className="dbk-overlay">
  <form className="dbk-sheet" onSubmit={save} role="dialog" aria-modal="true" aria-label={editingId?'Edit deal':'Add a deal'}>
   <header className="dbk-head">
    <div className="dbk-head-copy"><span className="dbk-kicker">{editingId?'Update record':'New record'}</span><h2>{editingId?'Edit deal':'Add a deal'}</h2></div>
    <button type="button" className="dbk-close" onClick={()=>setForm(null)} aria-label="Close"><X size={18}/></button>
   </header>
   <div className="dbk-body"><div className="dbk-form">
    <Field label="Deal title" wide><input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Chrome ore, 200 tonnes"/></Field>
    <Field label="Customer / supplier"><input required value={form.counterparty_name} onChange={e=>setForm({...form,counterparty_name:e.target.value})}/></Field>
    <Field label="Reference (optional)"><input value={form.reference_code} onChange={e=>setForm({...form,reference_code:e.target.value})} placeholder="Created for you if left empty"/></Field>
    <Field label="Source"><select value={form.source_type} onChange={e=>setForm({...form,source_type:e.target.value,source_order_id:''})}><option value="external">External deal</option><option value="oreconnect">OreConnect order</option></select></Field>
    {form.source_type==='oreconnect'&&<Field label="Select order"><select required value={form.source_order_id} onChange={e=>{const o=orders.find(x=>x.id===e.target.value);setForm({...form,source_order_id:e.target.value,deal_value:o?.amount??form.deal_value,currency:o?.currency??form.currency});}}><option value="">Choose order</option>{orders.map(o=><option key={o.id} value={o.id}>{o.rfqs?.title||'Order'} · {money(o.amount,o.currency)}</option>)}</select></Field>}
    <Field label="Status"><select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></Field>
    <Field label="Deal value"><input type="number" inputMode="decimal" min="0" step=".01" required value={form.deal_value} onChange={e=>setForm({...form,deal_value:e.target.value})} placeholder="0.00"/></Field>
    <Field label="Currency"><select value={form.currency} onChange={e=>setForm({...form,currency:e.target.value})}>{['USD','ZWG','ZWL','ZAR','BWP','EUR','GBP'].map(c=><option key={c}>{c}</option>)}</select></Field>
    <Field label="Deal date"><input type="date" required value={form.deal_date} onChange={e=>setForm({...form,deal_date:e.target.value})}/></Field>
    <Field label="Expected close"><input type="date" value={form.expected_close_date} onChange={e=>setForm({...form,expected_close_date:e.target.value})}/></Field>
    <Field label="Description" wide><textarea rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></Field>
   </div></div>
   <footer className="dbk-foot"><button type="button" className="dbk-btn dbk-btn-ghost" onClick={()=>setForm(null)}>Cancel</button><button className="dbk-btn dbk-btn-primary" disabled={saving}>{saving?'Saving…':'Save deal'}</button></footer>
  </form>
 </div>}

 {selected&&(()=>{
  const tx=selected.dealbook_transactions||[],files=selected.dealbook_attachments||[];
  const sum=k=>tx.filter(x=>x.transaction_type===k).reduce((s,x)=>s+Number(x.amount),0);
  const invoiced=sum('invoice'),received=sum('payment'),canRemove=['owner','admin','manager','finance'].includes(role);
  const startEdit=()=>{setForm({title:selected.title,reference_code:selected.reference_code,counterparty_name:selected.counterparty_name,source_type:selected.source_type,source_order_id:selected.source_order_id||"",description:selected.description||"",deal_date:selected.deal_date,expected_close_date:selected.expected_close_date||"",currency:selected.currency,deal_value:String(selected.deal_value),status:selected.status});setEditingId(selected.id);closeDeal();};
  const askDeleteDeal=()=>{if(files.length)return setConfirm({title:'Remove the documents first',body:'This deal still has documents attached. Delete them, then delete the deal.',info:true});setConfirm({title:'Delete this deal?',body:`“${selected.title}” and all of its financial entries will be removed. This cannot be undone.`,label:'Delete deal',run:async()=>{const {error}=await supabase.from("dealbook_deals").delete().eq("id",selected.id).eq("company_id",activeCompany.id);if(error)onNotice?.("error",error.message);else{closeDeal();onNotice?.("success","Deal deleted.");load();}}});};
  const askDeleteEntry=t=>setConfirm({title:'Delete this entry?',body:`${ENTRY_TYPES[t.transaction_type]?.label||'Entry'} of ${money(t.amount,t.currency)} will be removed.`,label:'Delete entry',run:async()=>{const {error}=await supabase.from("dealbook_transactions").delete().eq("id",t.id);if(error)onNotice?.("error",error.message);else{onNotice?.("success","Entry deleted.");setSelected(s=>s&&({...s,dealbook_transactions:(s.dealbook_transactions||[]).filter(x=>x.id!==t.id)}));load();}}});
  return <div className="dbk-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)closeDeal();}}>
   <section className="dbk-sheet" role="dialog" aria-modal="true" aria-label={selected.title}>
    <header className="dbk-head">
     <div className="dbk-head-copy">
      <div className="dbk-tags"><span className="dbk-ref">{selected.reference_code}</span><span className={`dbk-pill ${selected.status}`}>{String(selected.status).replace('_',' ')}</span></div>
      <h2>{selected.title}</h2><p>{selected.counterparty_name}</p>
     </div>
     <button type="button" className="dbk-close" onClick={closeDeal} aria-label="Close"><X size={18}/></button>
    </header>
    <div className="dbk-body">
     <div className="dbk-stats">
      <div><small>Deal value</small><strong>{money(selected.deal_value,selected.currency)}</strong></div>
      <div><small>Invoiced</small><strong>{money(invoiced,selected.currency)}</strong></div>
      <div><small>Received</small><strong className="is-good">{money(received,selected.currency)}</strong></div>
      <div><small>Outstanding</small><strong className={invoiced-received>0?'is-warn':''}>{money(Math.max(0,invoiced-received),selected.currency)}</strong></div>
     </div>

     {canDeal&&<div className="dbk-toolbar">
      <label className="dbk-status"><span>Status</span><select value={selected.status} onChange={async e=>{const s=e.target.value,{error}=await supabase.from('dealbook_deals').update({status:s}).eq('id',selected.id);if(error)onNotice?.('error',error.message);else{setSelected({...selected,status:s});load();}}}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
      <div className="dbk-toolbar-actions">
       <button type="button" className="dbk-btn dbk-btn-edit" onClick={startEdit}><Pencil size={16}/> Edit deal</button>
       <button type="button" className="dbk-btn dbk-btn-danger" onClick={askDeleteDeal}><Trash2 size={16}/> Delete deal</button>
      </div>
     </div>}

     <section className="dbk-section">
      <div className="dbk-section-head"><h3>Financial entries</h3>{canMoney&&!entry&&<button type="button" className="dbk-btn dbk-btn-primary dbk-btn-small" onClick={()=>{setEditingTransaction(null);setEntry({type:'invoice',amount:'',date:today(),due:'',reference:'',notes:''});}}><Plus size={16}/> Add entry</button>}</div>
      {entry&&<form className="dbk-entry-form" onSubmit={saveEntry}>
       <h4>{editingTransaction?'Edit financial entry':'New financial entry'}</h4>
       <div className="dbk-segment" role="radiogroup" aria-label="Entry type">{Object.entries(ENTRY_TYPES).map(([key,{label,Icon}])=><button type="button" key={key} role="radio" aria-checked={entry.type===key} className={`${key} ${entry.type===key?'is-on':''}`} onClick={()=>setEntry({...entry,type:key,due:''})}><Icon size={15}/> {label}</button>)}</div>
       <div className="dbk-form">
        <Field label={`Amount (${selected.currency})`}><input type="number" inputMode="decimal" min=".01" step=".01" required value={entry.amount} onChange={e=>setEntry({...entry,amount:e.target.value})} placeholder="0.00"/></Field>
        <Field label="Date"><input type="date" value={entry.date} onChange={e=>setEntry({...entry,date:e.target.value})}/></Field>
        {entry.type==='invoice'&&<Field label="Due date"><input type="date" value={entry.due} onChange={e=>setEntry({...entry,due:e.target.value})}/></Field>}
        <Field label="Reference"><input value={entry.reference} onChange={e=>setEntry({...entry,reference:e.target.value})} placeholder="e.g. INV-001"/></Field>
        <Field label="Notes" wide><input value={entry.notes} onChange={e=>setEntry({...entry,notes:e.target.value})}/></Field>
       </div>
       <div className="dbk-form-actions"><button type="button" className="dbk-btn dbk-btn-ghost" onClick={()=>{setEntry(null);setEditingTransaction(null);}}>Cancel</button><button className="dbk-btn dbk-btn-primary" disabled={saving}>{saving?'Saving…':editingTransaction?'Update entry':'Save entry'}</button></div>
      </form>}
      {tx.length?<ul className="dbk-list">{tx.map(t=>{const meta=ENTRY_TYPES[t.transaction_type]||ENTRY_TYPES.invoice,Icon=meta.Icon;return <li key={t.id}>
       <span className={`dbk-tile ${t.transaction_type}`}><Icon size={17}/></span>
       <span className="dbk-row-main"><b>{meta.label}</b><small>{t.reference||'No reference'} · {t.transaction_date}</small></span>
       <strong className="dbk-amount">{money(t.amount,t.currency)}</strong>
       <span className="dbk-row-actions">
        {canMoney&&<button type="button" className="dbk-icon-btn edit" aria-label="Edit entry" title="Edit entry" onClick={()=>{setEditingTransaction(t);setEntry({type:t.transaction_type,amount:String(t.amount),date:t.transaction_date,due:t.due_date||"",reference:t.reference||"",notes:t.notes||""});}}><Pencil size={15}/></button>}
        {canRemove&&<button type="button" className="dbk-icon-btn danger" aria-label="Delete entry" title="Delete entry" onClick={()=>askDeleteEntry(t)}><Trash2 size={15}/></button>}
       </span>
      </li>;})}</ul>:!entry&&<p className="dbk-empty-line">No financial entries yet.</p>}
     </section>

     <section className="dbk-section">
      <div className="dbk-section-head"><h3>Invoices, receipts &amp; documents</h3></div>
      {files.length?<ul className="dbk-list">{files.map(a=><li key={a.id}>
       <span className="dbk-tile file"><Paperclip size={17}/></span>
       <span className="dbk-row-main"><b title={a.file_name}>{a.file_name}</b><small>{(a.size_bytes/1024/1024).toFixed(2)} MB · {new Date(a.created_at).toLocaleDateString()}</small></span>
       <span className="dbk-row-actions">
        <button type="button" className="dbk-icon-btn file" aria-label="Open document" title="Open document" onClick={()=>openAttachment(a)}><ExternalLink size={15}/></button>
        {canRemove&&<button type="button" className="dbk-icon-btn danger" aria-label="Delete document" title="Delete document" onClick={()=>setConfirm({title:'Delete this document?',body:`“${a.file_name}” will be removed from this deal.`,label:'Delete document',run:()=>deleteAttachment(a)})}><Trash2 size={15}/></button>}
       </span>
      </li>)}</ul>:<p className="dbk-empty-line">No documents attached.</p>}
      {canMoney&&<label className={`dbk-upload ${attachmentBusy?'is-busy':''}`}>
       <span className="dbk-tile file"><Upload size={18}/></span>
       <span className="dbk-row-main"><b>{attachmentBusy?'Uploading…':'Attach a file'}</b><small>Invoice, receipt or document · PDF, JPG, PNG or WebP · up to 10 MB</small></span>
       <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={attachmentBusy} onChange={e=>{uploadAttachment(e.target.files?.[0]);e.target.value="";}}/>
      </label>}
     </section>
    </div>
   </section>
  </div>;})()}

 {confirm&&<div className="dbk-overlay dbk-overlay-top" onMouseDown={e=>{if(e.target===e.currentTarget&&!confirmBusy)setConfirm(null);}}>
  <section className="dbk-confirm" role="alertdialog" aria-modal="true" aria-label={confirm.title}>
   <span className={`dbk-tile ${confirm.info?'invoice':'expense'}`}><AlertTriangle size={20}/></span>
   <h3>{confirm.title}</h3><p>{confirm.body}</p>
   <div className="dbk-form-actions">{confirm.info?<button type="button" className="dbk-btn dbk-btn-primary" onClick={()=>setConfirm(null)}>OK, got it</button>:<><button type="button" className="dbk-btn dbk-btn-ghost" disabled={confirmBusy} onClick={()=>setConfirm(null)}>Cancel</button><button type="button" className="dbk-btn dbk-btn-danger-solid" disabled={confirmBusy} onClick={async()=>{setConfirmBusy(true);try{await confirm.run?.();}finally{setConfirmBusy(false);setConfirm(null);}}}>{confirmBusy?'Deleting…':confirm.label}</button></>}</div>
  </section>
 </div>}
 </div>,document.body)}
 </main>;
}
function Field({label,wide,children}){return <label className={`dbk-field ${wide?'is-wide':''}`}><span>{label}</span>{children}</label>;}
