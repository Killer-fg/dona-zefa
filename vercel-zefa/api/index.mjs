import {guia} from '../guia.mjs'
import {receber} from '../livepix.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID,createHash,createHmac,timingSafeEqual} from 'node:crypto'
import {abrir} from '../banco.mjs'
const {PORT=3060,ORIGEM,ADMIN_SENHA,CAKTO_LINK,CAKTO_SECRET,CAKTO_PRODUTO,PASTA}=process.env
const INSTAGRAM='prediodazefaa'
const origin=ORIGEM||'http://127.0.0.1:'+PORT
if(ORIGEM&&(!ORIGEM.startsWith('https://')||!ADMIN_SENHA||ADMIN_SENHA.length<16))throw Error('Defina HTTPS e senha forte')
const cakto=!!(ORIGEM&&INSTAGRAM&&CAKTO_LINK&&CAKTO_SECRET&&CAKTO_PRODUTO&&new URL(CAKTO_LINK).origin==='https://pay.cakto.com.br')
const link=process.env.EBOOK_CHECKOUT?.trim()||'https://pay.cakto.com.br/3ewbiew_1471406'
const checkout=link&&URL.canParse(link)&&new URL(link).protocol==='https:'?link:null
let ready
function igual(a,b){
 const x=Buffer.from(String(a)),y=Buffer.from(String(b))
 return x.length===y.length&&timingSafeEqual(x,y)
}

export default async function handler(req,res){
 if(!ORIGEM||!ADMIN_SENHA||!process.env.TURSO_DATABASE_URL||!process.env.TURSO_AUTH_TOKEN)return res.status(503).end()
 const path='/'+String(req.query.rota||'')
 const db=await (ready??=abrir().catch(e=>{ready=null;throw e}))
 const out=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 try{
 if(req.headers.host!==new URL(origin).host)return out(403)
 if(path.startsWith('/admin')&&ADMIN_SENHA&&!igual(req.headers.authorization,'Basic '+Buffer.from('zefa:'+ADMIN_SENHA).toString('base64'))){
  res.setHeader('WWW-Authenticate','Basic realm="Dona Zefa"')
  return out(401)
 }
 const token=req.headers.cookie?.match(/(?:^|; *)zefa=([a-f0-9-]{36})(?:;|$)/)?.[1]
 if(path==='/opcoes'&&!token)res.setHeader('Set-Cookie','zefa='+randomUUID()+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax'+(ORIGEM?'; Secure':''))
 if(req.method==='GET'){
  if(path==='/admin')return res.setHeader('Content-Type','text/html;charset=utf-8').end(readFileSync(new URL('../portaria.html',import.meta.url)))
  if(path==='/opcoes')return out(200,{vagas:await db.vagas(),instagram:INSTAGRAM,checkout,cobrar:false,reserva:token?await db.acompanhar(createHash('sha256').update(token).digest('hex')):null})
  if(path==='/admin/lista')return out(200,await db.listar())
  if(path.startsWith('/admin/foto/')||path.startsWith('/admin/pet/')){
   const img=path.startsWith('/admin/pet/')?await db.pet(path.slice(11)):await db.foto(path.slice(12))
   if(img){res.setHeader('Content-Type','image/jpeg');return res.end(Buffer.from(img))}
  }
 }
 if(req.method==='POST'&&req.headers['content-type']?.split(';')[0]==='application/json'){
  if(path!=='/cakto'&&path!=='/livepix'&&req.headers.origin!==origin)return out(403)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>2810000)return out(413)}
  const body=JSON.parse(raw)
  if(path==='/consulta'){
   const {valor,modo}=body
   if(typeof valor!=='string'||!valor.trim()||valor.length>80||!['perfil','nome'].includes(modo))return out(400)
   const perfil=valor.trim().toLowerCase().replace(/^@/,'')
   const reserva=modo==='perfil'&&/^[a-z0-9_.]{1,30}$/.test(perfil)?await db.consultar(perfil):null
   return out(200,{enderecos:guia(valor,modo),reserva:reserva?.ape??null})
  }
  if(path==='/livepix'){await receber(body,db);return out(200,{ok:true})}
  if(path==='/cakto'){
   const t=req.headers['x-cakto-timestamp']
   if(!cakto||!/^\d+$/.test(t)||Math.abs(Date.now()/1000-Number(t))>300||!igual(body.secret,CAKTO_SECRET)||!igual(req.headers['x-cakto-signature'],'v1='+createHmac('sha256',CAKTO_SECRET).update(t+'.'+raw).digest('hex')))return out(403)
   if(String(body.data?.product?.id)===CAKTO_PRODUTO)await db.evento(body.event,body.data)
   return out(200,{ok:true})
  }
  if(path==='/admin/revisar'){await db.revisar(body.id,body.etapa);return out(200,{ok:true})}
  if(path==='/pedidos'){
   if(!token)return out(400,{erro:'Ative os cookies e recarregue a página.'})
   if(body.config||body.pet||body.quadro)return out(409,{erro:'Combine os extras pelo Direct da @prediodazefa.'})
   const p=await db.salvar(body,null,createHash('sha256').update(token).digest('hex'))
   return out(201,p)
  }
 }
 out(404)
 }catch(e){if(path==='/cakto'||path==='/livepix')return out(500);out(400,{erro:e.code||e instanceof SyntaxError||e.name!=='Error'?'Não foi possível salvar. Confira os dados.':e.message})}
}