import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const out=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const env=(k:string)=>{const v=Deno.env.get(k);if(!v)throw new Error("Missing server secret: "+k);return v;};
const msisdn=(v:string)=>{const d=v.replace(/\D/g,"");if(/^07\d{8}$/.test(d))return "263"+d.slice(1);if(/^2637\d{8}$/.test(d))return d;throw new Error("Enter a valid Zimbabwe EcoCash number.");};
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  if(req.method!=="POST")return out({error:"Method not allowed"},405);
  const bearer=req.headers.get("Authorization");if(!bearer?.startsWith("Bearer "))return out({error:"Sign in required"},401);
  const url=env("SUPABASE_URL"), anon=env("SUPABASE_ANON_KEY"), key=env("SUPABASE_SERVICE_ROLE_KEY");
  const userClient=createClient(url,anon,{global:{headers:{Authorization:bearer}}}), admin=createClient(url,key);
  const {data:u,error:ue}=await userClient.auth.getUser();if(ue||!u.user)return out({error:"Invalid session"},401);
  const b=await req.json(), companyId=String(b.companyId||""), planId=String(b.planId||""), phone=msisdn(String(b.phone||""));
  const {data:m}=await admin.from("company_members").select("role").eq("company_id",companyId).eq("user_id",u.user.id).eq("status","active").maybeSingle();
  if(!m||!["owner","admin","manager"].includes(m.role))return out({error:"Company manager permission required"},403);
  const {data:p}=await admin.from("subscription_plans").select("*").eq("id",planId).eq("is_active",true).eq("category","paid").maybeSingle();
  if(!p||p.currency!=="USD")return out({error:"Plan unavailable"},400);
  const {data:active}=await admin.from("company_subscriptions").select("id").eq("company_id",companyId).eq("status","active").gt("ends_at",new Date().toISOString()).limit(1);
  if(active?.length)return out({error:"Company already has an active subscription"},409);
  const ref="OC"+crypto.randomUUID().replaceAll("-","").slice(0,24);
  const {data:a,error:ae}=await admin.from("ecocash_payment_attempts").insert({company_id:companyId,plan_id:planId,created_by:u.user.id,customer_msisdn:phone,client_correlator:ref,amount:p.price}).select("id").single();
  if(ae)throw ae;
  const base=env("ECOCASH_API_BASE_URL").replace(/\/$/,"");
  const payload={clientCorrelator:ref,referenceCode:ref,tranType:"MER",endUserId:phone,
   paymentAmount:{charginginformation:{amount:Number(p.price),currency:"USD",description:"OreConnect "+p.name+" subscription"},chargeMetaData:{channel:"WEB",purchaseCategoryCode:"Online Payment",onBeHalfOf:"ECOCASH"}},
   merchantCode:env("ECOCASH_MERCHANT_CODE"),merchantPin:env("ECOCASH_MERCHANT_PIN"),merchantNumber:env("ECOCASH_MERCHANT_NUMBER"),
   countryCode:"ZW",terminalID:env("ECOCASH_TERMINAL_ID"),location:Deno.env.get("ECOCASH_LOCATION")||"Harare",
   superMerchantName:Deno.env.get("ECOCASH_SUPER_MERCHANT_NAME")||"ORECONNECT",merchantName:Deno.env.get("ECOCASH_MERCHANT_NAME")||"ORECONNECT"};
  const response=await fetch(base+"/transactions/amount/",{method:"POST",headers:{Authorization:"Basic "+btoa(env("ECOCASH_USERNAME")+":"+env("ECOCASH_PASSWORD")),"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok){await admin.from("ecocash_payment_attempts").update({status:"failed",provider_response:result,updated_at:new Date().toISOString()}).eq("id",a.id);return out({error:"EcoCash rejected the payment request",details:result},400);}
  if(result.responseCode==="00"||String(result.transactionOperationStatus).toLowerCase()==="charged"){
   const {error}=await admin.rpc("finalize_ecocash_subscription_payment",{p_attempt_id:a.id,p_provider_reference:String(result.ecocashReference||""),p_provider_response:result});if(error)throw error;
   return out({status:"paid",attemptId:a.id,reference:result.ecocashReference||ref});
  }
  await admin.from("ecocash_payment_attempts").update({provider_response:result,updated_at:new Date().toISOString()}).eq("id",a.id);
  return out({status:"pending",attemptId:a.id,message:"Approve the EcoCash prompt, then check the transaction status."},202);
 }catch(e){return out({error:e instanceof Error?e.message:"Payment could not be started"},500);}
});
