import { useEffect, useState } from "react";
import { Cookie, Settings2 } from "lucide-react";
import "./cookie-consent.css";
const KEY = "oreconnect-cookie-consent-v1";
const readChoice = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
export default function CookieConsent() {
  const [choice,setChoice]=useState(readChoice),[settings,setSettings]=useState(false);
  const [analytics,setAnalytics]=useState(false),[marketing,setMarketing]=useState(false);
  useEffect(()=>{const open=()=>{const saved=readChoice();setAnalytics(!!saved?.analytics);setMarketing(!!saved?.marketing);setSettings(true);};window.addEventListener("oreconnect:cookie-settings",open);return()=>window.removeEventListener("oreconnect:cookie-settings",open);},[]);
  const save=(next)=>{const value={necessary:true,analytics:!!next.analytics,marketing:!!next.marketing,savedAt:new Date().toISOString(),version:1};try{localStorage.setItem(KEY,JSON.stringify(value));}catch{}setChoice(value);setSettings(false);};
  if(choice&&!settings)return null;
  return <div className="oc-cookie-wrap" role="region" aria-label="Cookie preferences"><section className="oc-cookie-card">
    <div className="oc-cookie-icon"><Cookie size={20}/></div><div className="oc-cookie-copy">
      <strong>{settings?"Cookie preferences":"Your privacy matters"}</strong>
      <p>OreConnect uses essential browser storage for sign-in, security and core features. Optional analytics and marketing storage are off unless you choose them. See our <a href="/legal/privacy.html#cookies">Privacy Policy</a>.</p>
      {settings&&<div className="oc-cookie-options">
        <label><span><b>Essential storage</b><small>Required for authentication and security.</small></span><input type="checkbox" checked disabled/></label>
        <label><span><b>Analytics</b><small>Usage measurement. Not currently activated.</small></span><input type="checkbox" checked={analytics} onChange={e=>setAnalytics(e.target.checked)}/></label>
        <label><span><b>Marketing</b><small>Promotional measurement. Not currently activated.</small></span><input type="checkbox" checked={marketing} onChange={e=>setMarketing(e.target.checked)}/></label>
      </div>}
    </div><div className="oc-cookie-actions">{!settings?<><button className="oc-cookie-primary" onClick={()=>save({analytics:true,marketing:true})}>Accept all</button><button onClick={()=>save({analytics:false,marketing:false})}>Reject optional</button><button onClick={()=>setSettings(true)}><Settings2 size={14}/> Preferences</button></>:<><button className="oc-cookie-primary" onClick={()=>save({analytics,marketing})}>Save preferences</button><button onClick={()=>save({analytics:false,marketing:false})}>Reject optional</button></>}</div>
  </section></div>;
}
