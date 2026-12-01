import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Building2, Camera, Check, ChevronDown, ImagePlus, Mail, Pencil, Plus, Shield, Trash2, UserPlus, Users, X } from 'lucide-react';
import './company-management.css';

const ROLE_OPTIONS = [
  ['sales', 'Sales'], ['finance', 'Finance'], ['member', 'Member'], ['viewer', 'Viewer'],
];
const BUSINESS_TYPES = [
  ['mine_operator', 'Mine operator'], ['mining_contractor', 'Mining contractor'],
  ['equipment_supplier', 'Equipment supplier'], ['consumables_supplier', 'Consumables supplier'],
  ['logistics_provider', 'Logistics provider'], ['assay_lab', 'Assay laboratory'],
  ['professional_services', 'Professional services'], ['rental_provider', 'Equipment rental provider'],
  ['buyer_offtaker', 'Buyer / offtaker'], ['other', 'Other mining business'],
];
const emptyProfile = { legal_name: '', trading_name: '', registration_number: '', business_type: 'other', country_code: 'ZW', province: '', city: '', address: '', description: '', website: '' };
const emptyPrivateInfo = { contact_person: '', contact_email: '', phone: '', whatsapp: '', contact_visibility: 'members_only' };
const extFor = (file) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file?.type] || 'jpg');
const prepareCompanyImage = async (file) => {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: blob.type || 'image/webp', lastModified: Date.now() });
  } catch {
    return file;
  }
};
const labelFor = (company) => company?.trading_name || company?.legal_name || 'Company';

export default function CompanyManagement({ company, session, onNotice, onRefreshCompanies }) {
  const [section, setSection] = useState('profile');
  const [profile, setProfile] = useState(emptyProfile);
  const [privateInfo, setPrivateInfo] = useState(emptyPrivateInfo);
  const [gallery, setGallery] = useState([]);
  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [editing, setEditing] = useState(false);
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryAlt, setGalleryAlt] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [captionDrafts, setCaptionDrafts] = useState({});
  const [brandPreviews, setBrandPreviews] = useState({});

  useEffect(() => () => {
    Object.values(brandPreviews).forEach((url) => {
      if (typeof url === 'string' && url.startsWith('blob:')) URL.revokeObjectURL(url);
    });
  }, [brandPreviews]);

  const canManage = ['owner', 'admin', 'manager'].includes(company?.member_role);
  const companyId = company?.id;
  const galleryWithUrls = useMemo(() => gallery.map((item) => ({
    ...item,
    url: supabase.storage.from('company-media').getPublicUrl(item.storage_path).data.publicUrl,
  })), [gallery]);

  const load = useCallback(async () => {
    if (!session?.user?.id) return;
    setLoading(true);
    const inviteQuery = supabase.from('company_members').select('id,company_id,role,status,companies(legal_name,trading_name)').eq('user_id', session.user.id).eq('status', 'invited');
    if (!companyId) {
      const inviteResult = await inviteQuery;
      if (!inviteResult.error) setInvites(inviteResult.data || []);
      setLoading(false);
      return;
    }
    const [galleryResult, memberResult, privateResult, inviteResult] = await Promise.all([
      supabase.from('company_media').select('id,storage_path,caption,alt_text,display_order,uploaded_by,created_at').eq('company_id', companyId).order('display_order').order('created_at'),
      supabase.rpc('list_company_members', { p_company_id: companyId }),
      supabase.from('company_private').select('contact_person,contact_email,phone,whatsapp,contact_visibility').eq('company_id', companyId).maybeSingle(),
      inviteQuery,
    ]);
    if (galleryResult.error) onNotice?.('error', galleryResult.error.message);
    else setGallery(galleryResult.data || []);
    if (memberResult.error) onNotice?.('error', memberResult.error.message);
    else setMembers((memberResult.data || []).map((row) => ({ ...row, profile: { full_name: row.full_name, avatar_path: row.avatar_path } })));
    if (!privateResult.error && privateResult.data) setPrivateInfo((current) => ({ ...current, ...privateResult.data }));
    if (!inviteResult.error) setInvites(inviteResult.data || []);
    setLoading(false);
  }, [companyId, session?.user?.id]);

  useEffect(() => {
    setPrivateInfo(emptyPrivateInfo);
    setBrandPreviews({});
    setGallery([]);
    setMembers([]);
    setSelectedPhoto(null);
    setCaptionDrafts({});
    if (company) setProfile({ ...emptyProfile, ...company });
    else setProfile(emptyProfile);
    load();
  }, [companyId, load]);

  const saveProfile = async (event) => {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    const { error } = await supabase.from('companies').update({
      legal_name: profile.legal_name.trim(), trading_name: profile.trading_name.trim() || null,
      registration_number: profile.registration_number.trim() || null, business_type: profile.business_type,
      country_code: profile.country_code.trim().toUpperCase(), province: profile.province.trim() || null,
      city: profile.city.trim() || null, address: profile.address.trim() || null,
      description: profile.description.trim() || null, website: profile.website.trim() || null,
    }).eq('id', companyId);
    setSaving(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', 'Company profile updated.');
    setEditing(false);
    onRefreshCompanies?.();
  };

  const savePrivate = async (event) => {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    const { error } = await supabase.from('company_private').upsert({ company_id: companyId, ...privateInfo }, { onConflict: 'company_id' });
    setSaving(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', 'Private contact details saved.');
  };

  const uploadBrandImage = async (kind, file) => {
    if (!file || !canManage || saving) return;
    const previewUrl = URL.createObjectURL(file);
    setBrandPreviews((current) => ({ ...current, [kind]: previewUrl }));
    const clearPreview = () => setBrandPreviews((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    let optimized;
    try {
      optimized = await prepareCompanyImage(file);
    } catch (error) {
      clearPreview();
      return onNotice?.('error', error.message);
    }
    if (optimized.size > 5 * 1024 * 1024) {
      clearPreview();
      return onNotice?.('error', 'This image is still over 5 MB after optimisation. Choose a smaller image.');
    }

    setSaving(true);
    const path = `${companyId}/profile/${kind}-${crypto.randomUUID()}.${extFor(optimized)}`;
    const storage = supabase.storage.from('company-media');
    const upload = await storage.upload(path, optimized, {
      upsert: false,
      contentType: optimized.type,
      cacheControl: '3600',
    });
    if (upload.error) {
      setSaving(false);
      clearPreview();
      return onNotice?.('error', upload.error.message);
    }

    const column = kind === 'logo' ? 'logo_path' : 'cover_path';
    const oldPath = company?.[column];
    const update = await supabase.from('companies').update({ [column]: path }).eq('id', companyId);
    if (update.error) {
      await storage.remove([path]);
      setSaving(false);
      clearPreview();
      return onNotice?.('error', update.error.message);
    }

    const savedUrl = storage.getPublicUrl(path).data.publicUrl;
    setBrandPreviews((current) => ({ ...current, [kind]: `${savedUrl}?v=${Date.now()}` }));
    if (oldPath && oldPath !== path) {
      const cleanup = await storage.remove([oldPath]);
      if (cleanup.error) onNotice?.('error', `Image saved, but the previous image could not be removed: ${cleanup.error.message}`);
    }
    setSaving(false);
    onNotice?.('success', `${kind === 'logo' ? 'Logo' : 'Cover image'} updated in your workspace and company profile.`);
    await onRefreshCompanies?.();
  };

  const addGalleryPhoto = async (event) => {
    event.preventDefault();
    const file = selectedPhoto;
    if (!file || !canManage) return;
    let optimized;
    try { optimized = await prepareCompanyImage(file); } catch (error) { return onNotice?.('error', error.message); }
    if (optimized.size > 5 * 1024 * 1024) return onNotice?.('error', 'This image is still over 5 MB after optimisation. Choose a smaller image.');
    setSaving(true);
    const path = `${companyId}/gallery/${crypto.randomUUID()}.${extFor(optimized)}`;
    const upload = await supabase.storage.from('company-media').upload(path, optimized, { upsert: false, contentType: optimized.type, cacheControl: '3600' });
    if (upload.error) { setSaving(false); return onNotice?.('error', upload.error.message); }
    const insert = await supabase.from('company_media').insert({ company_id: companyId, storage_path: path, caption: galleryCaption.trim() || null, alt_text: galleryAlt.trim() || galleryCaption.trim() || labelFor(company), display_order: gallery.length, uploaded_by: session.user.id });
    if (insert.error) {
      await supabase.storage.from('company-media').remove([path]);
      setSaving(false);
      return onNotice?.('error', insert.error.message);
    }
    setSelectedPhoto(null); setGalleryCaption(''); setGalleryAlt('');
    setSaving(false); onNotice?.('success', 'Photo added to company gallery.'); load();
  };

  const deletePhoto = async (item) => {
    if (!canManage || !window.confirm('Remove this photo from the company gallery?')) return;
    setSaving(true);
    const removed = await supabase.from('company_media').delete().eq('id', item.id).eq('company_id', companyId);
    if (removed.error) { setSaving(false); return onNotice?.('error', removed.error.message); }
    const storage = await supabase.storage.from('company-media').remove([item.storage_path]);
    setSaving(false);
    if (storage.error) onNotice?.('error', `Photo record removed, but file cleanup failed: ${storage.error.message}`);
    else onNotice?.('success', 'Photo removed.');
    load();
  };

  const saveCaption = async (item) => {
    if (!canManage) return;
    const caption = (captionDrafts[item.id] ?? item.caption ?? '').trim();
    const { error } = await supabase.from('company_media').update({ caption: caption || null, alt_text: caption || item.alt_text || labelFor(company) }).eq('id', item.id).eq('company_id', companyId);
    if (error) return onNotice?.('error', error.message);
    setCaptionDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
    onNotice?.('success', 'Photo caption updated.');
    load();
  };

  const replacePhoto = async (item, file) => {
    if (!file || !canManage) return;
    let optimized;
    try { optimized = await prepareCompanyImage(file); } catch (error) { return onNotice?.('error', error.message); }
    if (optimized.size > 5 * 1024 * 1024) return onNotice?.('error', 'This image is still over 5 MB after optimisation. Choose a smaller image.');
    setSaving(true);
    const path = `${companyId}/gallery/${crypto.randomUUID()}.${extFor(optimized)}`;
    const upload = await supabase.storage.from('company-media').upload(path, optimized, { upsert: false, contentType: optimized.type, cacheControl: '3600' });
    if (upload.error) { setSaving(false); return onNotice?.('error', upload.error.message); }
    const update = await supabase.from('company_media').update({ storage_path: path, uploaded_by: session.user.id }).eq('id', item.id).eq('company_id', companyId);
    if (update.error) {
      await supabase.storage.from('company-media').remove([path]);
      setSaving(false);
      return onNotice?.('error', update.error.message);
    }
    const cleanup = await supabase.storage.from('company-media').remove([item.storage_path]);
    setSaving(false);
    if (cleanup.error) onNotice?.('error', `Photo replaced, but old file cleanup failed: ${cleanup.error.message}`);
    else onNotice?.('success', 'Photo replaced.');
    load();
  };

  const movePhoto = async (item, direction) => {
    const index = gallery.findIndex((photo) => photo.id === item.id);
    const next = index + direction;
    if (next < 0 || next >= gallery.length) return;
    const copy = [...gallery];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setSaving(true);
    const results = await Promise.all(copy.map((photo, order) => supabase.from('company_media').update({ display_order: order }).eq('id', photo.id).eq('company_id', companyId)));
    setSaving(false);
    const failed = results.find((result) => result.error);
    if (failed) return onNotice?.('error', failed.error.message);
    load();
  };

  const inviteMember = async (event) => {
    event.preventDefault();
    if (!canManage || !inviteEmail.trim()) return;
    setSaving(true);
    const { data, error } = await supabase.functions.invoke('invite-company-member', { body: { company_id: companyId, email: inviteEmail.trim(), role: inviteRole } });
    setSaving(false);
    if (error) return onNotice?.('error', error.message);
    if (data?.error) return onNotice?.('error', data.error);
    setInviteEmail('');
    onNotice?.('success', data?.message || 'Invitation created.');
    load();
  };

  const updateMember = async (member, changes) => {
    if (!canManage || member.role === 'owner' || member.role === 'admin' || member.role === 'manager') return;
    setSaving(true);
    const { error } = await supabase.from('company_members').update(changes).eq('id', member.id).eq('company_id', companyId);
    setSaving(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', 'Team access updated.'); load();
  };

  const acceptInvite = async (invite) => {
    setSaving(true);
    const { error } = await supabase.rpc('accept_company_invitation', { p_company_id: invite.company_id });
    setSaving(false);
    if (error) return onNotice?.('error', error.message);
    onNotice?.('success', 'You joined the company workspace.');
    await onRefreshCompanies?.();
    load();
  };

  if (!company) return <div className="cm-empty"><Building2 size={24} /><strong>Select a company workspace</strong><p>Create a company profile or accept an invitation to continue.</p>{invites.map((invite) => <button key={invite.id} className="cm-btn primary" onClick={() => acceptInvite(invite)} disabled={saving}>Accept invitation · {labelFor(invite.companies)}</button>)}</div>;

  const storedLogoUrl = company.logo_path ? supabase.storage.from('company-media').getPublicUrl(company.logo_path).data.publicUrl : '';
  const storedCoverUrl = company.cover_path ? supabase.storage.from('company-media').getPublicUrl(company.cover_path).data.publicUrl : '';
  const logoUrl = brandPreviews.logo || storedLogoUrl;
  const coverUrl = brandPreviews.cover || storedCoverUrl;

  return <section className="cm-shell">
    <div className="cm-tabs" role="tablist" aria-label="Company management">
      <button className={section === 'profile' ? 'active' : ''} onClick={() => setSection('profile')}><Building2 size={16}/> Company profile</button>
      <button className={section === 'team' ? 'active' : ''} onClick={() => setSection('team')}><Users size={16}/> Team & access <span>{members.length}</span></button>
    </div>

    {section === 'profile' && <>
      <div className="cm-cover" style={coverUrl ? { backgroundImage: `linear-gradient(90deg, rgba(16,27,23,.72), rgba(16,27,23,.08)), url(${coverUrl})` } : undefined}>
        <div className="cm-cover-copy"><span className="eyebrow">COMPANY PROFILE</span><h2>{labelFor(company)}</h2><p>{company.city || 'Location not set'}{company.province ? ` · ${company.province}` : ''}</p></div>
        {canManage && <label className="cm-image-action"><Camera size={15}/> Change cover<input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={(e) => { uploadBrandImage('cover', e.target.files?.[0]); e.target.value = ''; }}/></label>}
      </div>
      <div className="cm-profile-top">
        <div className="cm-logo-wrap">{logoUrl ? <img src={logoUrl} alt={`${labelFor(company)} logo`}/> : <Building2 size={28}/>}</div>
        <div className="cm-profile-title"><strong>{labelFor(company)}</strong><span>{company.business_type?.replaceAll('_', ' ')} · {company.verification_status || 'unverified'}</span></div>
        {canManage && <button className="cm-btn" onClick={() => setEditing(!editing)}><Pencil size={15}/>{editing ? 'Close editor' : 'Edit profile'}</button>}
        {canManage && <label className="cm-btn"><Camera size={15}/> Logo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={(e) => { uploadBrandImage('logo', e.target.files?.[0]); e.target.value = ''; }}/></label>}
      </div>
      {editing && <form className="cm-form" onSubmit={saveProfile}>
        <div className="cm-form-heading"><div><span className="eyebrow">PUBLIC INFORMATION</span><h3>Edit company details</h3></div><span className="cm-secure"><Shield size={14}/> Managers only</span></div>
        <div className="cm-form-grid">
          <label>Registered / legal name<input required minLength="2" maxLength="180" value={profile.legal_name || ''} onChange={(e) => setProfile({ ...profile, legal_name: e.target.value })}/></label>
          <label>Trading name<input value={profile.trading_name || ''} onChange={(e) => setProfile({ ...profile, trading_name: e.target.value })}/></label>
          <label>Registration number<input value={profile.registration_number || ''} onChange={(e) => setProfile({ ...profile, registration_number: e.target.value })}/></label>
          <label>Business type<select value={profile.business_type || 'other'} onChange={(e) => setProfile({ ...profile, business_type: e.target.value })}>{BUSINESS_TYPES.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Country code<input required maxLength="2" value={profile.country_code || 'ZW'} onChange={(e) => setProfile({ ...profile, country_code: e.target.value })}/></label>
          <label>Province<input value={profile.province || ''} onChange={(e) => setProfile({ ...profile, province: e.target.value })}/></label>
          <label>City / town<input value={profile.city || ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })}/></label>
          <label>Website<input type="url" placeholder="https://" value={profile.website || ''} onChange={(e) => setProfile({ ...profile, website: e.target.value })}/></label>
          <label className="full">Business address<input value={profile.address || ''} onChange={(e) => setProfile({ ...profile, address: e.target.value })}/></label>
          <label className="full">Company description<textarea rows="4" maxLength="2000" value={profile.description || ''} onChange={(e) => setProfile({ ...profile, description: e.target.value })}/></label>
        </div>
        <div className="cm-actions"><button type="button" className="cm-btn" onClick={() => setEditing(false)}>Cancel</button><button className="cm-btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save company profile'}</button></div>
      </form>}
      <form className="cm-private-form" onSubmit={savePrivate}>
        <div className="cm-form-heading"><div><span className="eyebrow">PRIVATE COMPANY CONTACT</span><h3>Contact details</h3><p>Visible only to authorised company members and platform administrators.</p></div><Shield size={18}/></div>
        <div className="cm-form-grid">
          <label>Contact person<input disabled={!canManage} value={privateInfo.contact_person || ''} onChange={(e) => setPrivateInfo({ ...privateInfo, contact_person: e.target.value })}/></label>
          <label>Contact email<input disabled={!canManage} type="email" value={privateInfo.contact_email || ''} onChange={(e) => setPrivateInfo({ ...privateInfo, contact_email: e.target.value })}/></label>
          <label>Phone<input disabled={!canManage} value={privateInfo.phone || ''} onChange={(e) => setPrivateInfo({ ...privateInfo, phone: e.target.value })}/></label>
          <label>WhatsApp<input disabled={!canManage} value={privateInfo.whatsapp || ''} onChange={(e) => setPrivateInfo({ ...privateInfo, whatsapp: e.target.value })}/></label>
          <label className="full">Contact visibility<select disabled={!canManage} value={privateInfo.contact_visibility || 'members_only'} onChange={(e) => setPrivateInfo({ ...privateInfo, contact_visibility: e.target.value })}><option value="members_only">Company members only</option><option value="verified_members">Verified OreConnect members</option><option value="public">Public company directory</option></select></label>
        </div>
        {canManage && <div className="cm-actions"><button className="cm-btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save contact details'}</button></div>}
      </form>
      <div className="cm-gallery-section">
        <div className="cm-form-heading"><div><span className="eyebrow">COMPANY PHOTOGRAPHY</span><h3>Photo gallery</h3><p>Show your operations, equipment, facilities and completed work.</p></div><span className="cm-count">{gallery.length} photos</span></div>
        {canManage && <form className="cm-upload-row" onSubmit={addGalleryPhoto}><label className="cm-file-pick"><ImagePlus size={18}/><span>{selectedPhoto ? selectedPhoto.name : 'Choose a company photo'}</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setSelectedPhoto(e.target.files?.[0] || null)}/></label><input placeholder="Caption (optional)" value={galleryCaption} onChange={(e) => setGalleryCaption(e.target.value)}/><input placeholder="Image description" value={galleryAlt} onChange={(e) => setGalleryAlt(e.target.value)}/><button className="cm-btn primary" disabled={saving || !selectedPhoto}>{saving ? 'Uploading…' : 'Add photo'}</button></form>}
        {loading ? <p className="cm-muted">Loading company gallery…</p> : galleryWithUrls.length ? <div className="cm-gallery">{galleryWithUrls.map((photo, index) => <article className="cm-photo" key={photo.id}><img src={photo.url} alt={photo.alt_text || photo.caption || labelFor(company)}/><div className="cm-photo-meta">{canManage ? <input className="cm-caption-input" aria-label="Photo caption" value={captionDrafts[photo.id] ?? photo.caption ?? ''} placeholder="Add a caption" onChange={(e) => setCaptionDrafts((current) => ({ ...current, [photo.id]: e.target.value }))} onBlur={() => { if (captionDrafts[photo.id] !== undefined && captionDrafts[photo.id] !== (photo.caption || '')) saveCaption(photo); }}/ > : <strong>{photo.caption || 'Company photo'}</strong>}{canManage && <div className="cm-photo-actions"><label title="Replace photo" className="cm-photo-replace">↻<input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={(e) => { replacePhoto(photo, e.target.files?.[0]); e.target.value = ''; }}/></label><button title="Move earlier" disabled={!index || saving} onClick={() => movePhoto(photo, -1)}>↑</button><button title="Move later" disabled={index === gallery.length - 1 || saving} onClick={() => movePhoto(photo, 1)}>↓</button><button title="Delete photo" disabled={saving} onClick={() => deletePhoto(photo)}><Trash2 size={14}/></button></div>}</div></article>)}</div> : <div className="cm-gallery-empty"><ImagePlus size={22}/><span>No company photos have been added yet.</span></div>}
      </div>
    </>}

    {section === 'team' && <div className="cm-team-section">
      <div className="cm-form-heading"><div><span className="eyebrow">WORKSPACE ACCESS</span><h3>People in {labelFor(company)}</h3><p>Each employee signs in with their own OreConnect account. Never share manager credentials.</p></div><span className="cm-count">{members.filter((m) => m.status === 'active').length} active</span></div>
      {canManage && <form className="cm-invite-form" onSubmit={inviteMember}><label><Mail size={16}/> Employee email<input type="email" required placeholder="employee@company.com" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}/></label><label>Workspace role<select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>{ROLE_OPTIONS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label><button className="cm-btn primary" disabled={saving}><UserPlus size={16}/>{saving ? 'Sending…' : 'Invite employee'}</button></form>}
      <div className="cm-member-list">{members.map((member) => <div className="cm-member" key={member.id}><div className="cm-member-avatar">{(member.profile?.full_name || 'U').slice(0,1).toUpperCase()}</div><div className="cm-member-info"><strong>{member.profile?.full_name || `OreConnect member · ${member.user_id.slice(0,8)}`}</strong><span>{member.role} · {member.status}</span></div>{member.role === 'owner' || ['admin','manager'].includes(member.role) ? <span className="cm-owner-pill">{member.role}</span> : canManage && member.status === 'active' && ['sales','finance','member','viewer'].includes(member.role) ? <div className="cm-member-controls"><select aria-label="Change member role" value={member.role} disabled={saving} onChange={(e) => updateMember(member, { role: e.target.value })}>{ROLE_OPTIONS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select><button className="cm-btn subtle" disabled={saving} onClick={() => updateMember(member, { status: 'suspended' })}>Suspend</button></div> : canManage && member.status === 'suspended' && ['sales','finance','member','viewer'].includes(member.role) ? <button className="cm-btn subtle" disabled={saving} onClick={() => updateMember(member, { status: 'invited' })}>Re-invite</button> : <span className="cm-member-status">{member.status === 'invited' ? 'Awaiting acceptance' : member.status}</span>}</div>)}</div>
      {invites.length > 0 && <div className="cm-pending-invites"><h4>Invitations waiting for you</h4>{invites.map((invite) => <div key={invite.id}><span>{labelFor(invite.companies)} · {invite.role}</span><button className="cm-btn primary" disabled={saving} onClick={() => acceptInvite(invite)}><Check size={15}/> Accept invitation</button></div>)}</div>}
      <div className="cm-role-note"><Shield size={17}/><div><strong>Role permissions</strong><p>Owner, admin and manager control the company. Sales can manage listings and commercial communication. Finance can review procurement information. Members can collaborate. Viewers have read-only access.</p></div></div>
    </div>}
  </section>;
}
