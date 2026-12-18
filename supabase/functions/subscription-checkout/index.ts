import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":Deno.env.get("APP_ORIGIN")??"null","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS" };
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return Response.json({error:"Método não permitido."},{status:405,headers:cors});
 const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), token=Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
 if(!url||!anon||!service||!token) return Response.json({error:"Integração ainda não configurada."},{status:503,headers:cors});
 const auth=req.headers.get("Authorization");
 if(!auth?.startsWith("Bearer ")) return Response.json({error:"Não autenticado."},{status:401,headers:cors});
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:userData,error:userError}=await userClient.auth.getUser();
 if(userError||!userData.user?.email) return Response.json({error:"Sessão inválida ou e-mail ausente."},{status:401,headers:cors});
 const {data:role,error:roleError}=await userClient.rpc("access_role");
 if(roleError||!["admin","gerente"].includes(role??"")) return Response.json({error:"Somente administrador ou gerente pode contratar."},{status:403,headers:cors});
 let body:{plan_id?:string}; try{body=await req.json();}catch{return Response.json({error:"Requisição inválida."},{status:400,headers:cors});}
 if(!body.plan_id||!/^[0-9a-f-]{36}$/i.test(body.plan_id)) return Response.json({error:"Plano inválido."},{status:400,headers:cors});
 const admin=createClient(url,service,{auth:{persistSession:false}});
 const {data:farms,error:farmError}=await userClient.from("farms").select("id").limit(1), farm=farms?.[0];
 if(farmError||!farm) return Response.json({error:"Granja não encontrada."},{status:404,headers:cors});
 const {data:plan,error:planError}=await admin.from("subscription_plans").select("*").eq("id",body.plan_id).eq("active",true).single();
 if(planError||!plan) return Response.json({error:"Plano indisponível."},{status:404,headers:cors});
 if(!Number.isSafeInteger(plan.price_cents)||plan.price_cents<=0) return Response.json({error:"Preço do plano inválido."},{status:409,headers:cors});
 const {data:existing}=await admin.from("farm_subscriptions").select("status").eq("farm_id",farm.id).maybeSingle();
 if(existing?.status==="authorized") return Response.json({error:"A granja já possui assinatura ativa."},{status:409,headers:cors});
 const origin=Deno.env.get("APP_ORIGIN");
 if(!origin?.startsWith("https://")) return Response.json({error:"Configure APP_ORIGIN com a URL HTTPS oficial."},{status:503,headers:cors});
 const mpResponse=await fetch("https://api.mercadopago.com/preapproval",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Idempotency-Key":crypto.randomUUID()},body:JSON.stringify({
  reason:("Fazenda Santo Antônio - "+plan.name).slice(0,60),
  external_reference:farm.id+":"+userData.user.id+":"+plan.id,payer_email:userData.user.email,
  back_url:origin+"/assinatura?retorno=mercadopago",status:"pending",
  auto_recurring:{frequency:plan.billing_interval==="year"?12:1,frequency_type:"months",transaction_amount:plan.price_cents/100,currency_id:"BRL"}
 })});
 const mp=await mpResponse.json().catch(()=>({}));
 if(!mpResponse.ok||!mp.id||!mp.init_point){console.error("MP create failed",mpResponse.status,mp);return Response.json({error:"Não foi possível iniciar a contratação."},{status:502,headers:cors});}
 const {error:saveError}=await admin.from("farm_subscriptions").upsert({farm_id:farm.id,plan_id:plan.id,provider:"mercadopago",provider_subscription_id:String(mp.id),status:"pending",checkout_url:mp.init_point,payer_email:userData.user.email,updated_at:new Date().toISOString()},{onConflict:"farm_id"});
 if(saveError){console.error("Subscription persistence failed",saveError);return Response.json({error:"Checkout criado, mas o registro falhou. Contate o suporte antes de tentar novamente."},{status:500,headers:cors});}
 return Response.json({checkout_url:mp.init_point},{headers:cors});
});
