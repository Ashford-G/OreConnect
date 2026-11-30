import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const env=(k:string)=>{const v=Deno.env.get(k);if(!v)throw new Error("Missing server secret: "+k);return v;};
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  if(req.method!=="POST")return out({error:"Method not allowed"},405);
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return out({error:"Sign in required"},401);
  const url=env("SUPABASE_URL"),admin=createClient(url,env("SUPABASE_SERVICE_ROLE_KEY"));
  const user=createClient(url,env("SUPABASE_ANON_KEY"),{global:{headers:{Authorization:auth}}});
  const {data:u,error:ue}=await user.auth.getUser();if(ue||!u.user)return out({error:"Invalid session"},401);
  const {attemptId}=await req.json();
  const {data:a}=await admin.from("ecocash_payment_attempts").select("*").eq("id",attemptId).maybeSingle();
  if(!a)return out({error:"Payment attempt not found"},404);
  const {data:m}=await admin.from("company_members").select("id").eq("company_id",a.company_id).eq("user_id",u.user.id).eq("status","active").maybeSingle();
  if(!m)return out({error:"Company access required"},403);
  if(a.status==="paid")return out({status:"paid",reference:a.provider_reference});
  if(a.status==="failed")return out({status:"failed"});
  const base=env("ECOCASH_API_BASE_URL").replace(/\/$/,"");
  const response=await fetch(base+"/"+encodeURIComponent(a.customer_msisdn)+"/transactions/amount/"+encodeURIComponent(a.client_correlator),{headers:{Authorization:"Basic "+btoa(env("ECOCASH_USERNAME")+":"+env("ECOCASH_PASSWORD"))}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)return out({status:"pending",message:"EcoCash has not returned a final result yet"},202);
  const state=String(result.transactionOperationStatus||"").toLowerCase();
  if(result.responseCode==="00"||state==="charged"){
   const {error}=await admin.rpc("finalize_ecocash_subscription_payment",{p_attempt_id:a.id,p_provider_reference:String(result.ecocashReference||""),p_provider_response:result});if(error)throw error;
   return out({status:"paid",reference:result.ecocashReference||a.client_correlator});
  }
  if(["failed","rejected","declined"].includes(state)){await admin.from("ecocash_payment_attempts").update({status:"failed",provider_response:result,updated_at:new Date().toISOString()}).eq("id",a.id);return out({status:"failed"});}
  return out({status:"pending",message:"Still awaiting EcoCash confirmation"},202);
 }catch(e){return out({error:e instanceof Error?e.message:"Could not check payment"},500);}
});
