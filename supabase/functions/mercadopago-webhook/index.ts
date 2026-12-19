import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
async function verifySignature(req:Request,dataId:string){
 const secret=Deno.env.get("MERCADOPAGO_WEBHOOK_SECRET"), signature=req.headers.get("x-signature")??"", requestId=req.headers.get("x-request-id")??"";
 if(!secret||!signature||!requestId||!dataId)return false;
 const parts=Object.fromEntries(signature.split(",").map(p=>{const [k,...v]=p.trim().split("=");return[k,v.join("=")];}));
 if(!parts.ts||!parts.v1)return false;
 const manifest="id:"+dataId.toLowerCase()+";request-id:"+requestId+";ts:"+parts.ts+";";
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(manifest)));
 const expected=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
 if(expected.length!==parts.v1.length)return false;let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^parts.v1.charCodeAt(i);return diff===0;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const url=new URL(req.url),dataId=url.searchParams.get("data.id")??url.searchParams.get("id")??"";
 if(!await verifySignature(req,dataId))return new Response("Invalid signature",{status:401});
 const token=Deno.env.get("MERCADOPAGO_ACCESS_TOKEN"),sb=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!token||!sb||!service)return new Response("Not configured",{status:503});
 const notification=await req.json().catch(()=>({})),type=String(notification.type??url.searchParams.get("type")??"");
 if(!["subscription_preapproval","subscription_authorized_payment","payment"].includes(type))return new Response(null,{status:200});
 // Só o id assinado (data.id da URL) vale: o corpo não entra na assinatura do Mercado Pago.
 const bodyId=notification.data?.id!=null?String(notification.data.id):"";
 if(bodyId&&bodyId.toLowerCase()!==dataId.toLowerCase())return new Response("Resource mismatch",{status:400});
 const resourceId=dataId;
 const endpoint=type==="subscription_preapproval"?"https://api.mercadopago.com/preapproval/":type==="subscription_authorized_payment"?"https://api.mercadopago.com/authorized_payments/":"https://api.mercadopago.com/v1/payments/";
 const response=await fetch(endpoint+encodeURIComponent(resourceId),{headers:{Authorization:"Bearer "+token}});
 if(!response.ok)return new Response("Unable to verify resource",{status:502});
 const resource=await response.json(),admin=createClient(sb,service,{auth:{persistSession:false}});
 let preapprovalId=type==="subscription_preapproval"?String(resource.id??""):String(resource.preapproval_id??resource.metadata?.preapproval_id??"");
 let status=String(resource.status??"pending"),paymentId=type==="payment"?String(resource.id??""):String(resource.payment_id??resource.id??"");
 let amount=typeof resource.transaction_amount==="number"?Math.round(resource.transaction_amount*100):null;
 const {data:subscription}=preapprovalId?await admin.from("farm_subscriptions").select("id,farm_id").eq("provider_subscription_id",preapprovalId).maybeSingle():{data:null};
 if(subscription&&type==="subscription_preapproval"){
  const allowed=["pending","authorized","paused","cancelled"],safe=allowed.includes(status)?status:"pending";
  await admin.from("farm_subscriptions").update({status:safe,current_period_end:resource.auto_recurring?.end_date??resource.next_payment_date??null,cancelled_at:safe==="cancelled"?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",subscription.id);
 }
 const eventId=String(notification.id??(type+":"+resourceId+":"+status));
 await admin.from("subscription_payment_events").upsert({provider_event_id:eventId,farm_subscription_id:subscription?.id??null,provider_payment_id:paymentId||null,status,amount_cents:amount,payload:{type,resource_id:resourceId,status},occurred_at:resource.date_created??resource.date_approved??null},{onConflict:"provider_event_id",ignoreDuplicates:true});
 if(subscription&&type!=="subscription_preapproval"&&["approved","authorized"].includes(status))await admin.from("farm_subscriptions").update({status:"authorized",last_payment_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",subscription.id);
 if(subscription&&type!=="subscription_preapproval"&&["rejected","cancelled","refunded","charged_back"].includes(status))await admin.from("farm_subscriptions").update({status:status==="cancelled"?"cancelled":"past_due",updated_at:new Date().toISOString()}).eq("id",subscription.id);
 return new Response(null,{status:200});
});
