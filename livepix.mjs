const {LIVEPIX_CLIENT_ID:client,LIVEPIX_CLIENT_SECRET:secret,LIVEPIX_USER_ID:user}=process.env
export const pronto=Boolean(client&&secret&&user)
let token,expires=0
async function request(url,options){
 const res=await fetch(url,{...options,signal:AbortSignal.timeout(8000)})
 if(!res.ok)throw Error('LivePix indisponível. Tente novamente.')
 return res.json()
}
async function api(path,options={}){
 if(!pronto)throw Error('LivePix sem configuração.')
 if(Date.now()>=expires){
  const auth=await request('https://oauth.livepix.gg/oauth2/token',{
   method:'POST',body:new URLSearchParams({client_id:client,client_secret:secret,grant_type:'client_credentials',scope:'payments:read payments:write'})
  })
  if(!auth.access_token)throw Error('Não foi possível conectar ao LivePix.')
  token=auth.access_token
  expires=Date.now()+Math.max(0,(Number(auth.expires_in)||60)-30)*1000
 }
 const result=await request('https://api.livepix.gg/v2/payments'+path,{
  ...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}
 })
 return result.data
}
export async function checkout(amount){
 const data=await api('',{method:'POST',body:JSON.stringify({amount,currency:'BRL',redirectUrl:process.env.ORIGEM+'/?retorno=pix'})})
 if(!data?.reference||new URL(data.redirectUrl).origin!=='https://checkout.livepix.gg')throw Error('Checkout inválido.')
 return {reference:data.reference,link:data.redirectUrl}
}
export async function receber(body,db){
 const id=body?.resource?.id
 if(!pronto||body.clientId!==client||body.userId!==user||body.event!=='new'||body.resource?.type!=='payment'||!/^[a-f0-9]{24}$/i.test(id))return false
 const p=await api('/'+id)
 if(p?.id!==id||!p.proof||!Number.isInteger(p.amount)||p.amount<100||p.amount>500||p.currency!=='BRL'||!p.reference)return false
 return db.confirmarPix(p.reference,p.id,p.amount)
}
