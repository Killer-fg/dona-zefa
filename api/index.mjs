import {randomUUID,createHash,createHmac,timingSafeEqual} from 'node:crypto'
import {abrir} from '../banco.mjs'
const {PORT=3060,ORIGEM,ADMIN_SENHA,CAKTO_LINK,CAKTO_SECRET,CAKTO_PRODUTO,INSTAGRAM='prediodazefa',PASTA}=process.env
const origin=ORIGEM||'http://127.0.0.1:'+PORT
if(ORIGEM&&(!ORIGEM.startsWith('https://')||!ADMIN_SENHA||ADMIN_SENHA.length<16))throw Error('Defina HTTPS e senha forte')
const cobrar=!!(ORIGEM&&INSTAGRAM&&CAKTO_LINK&&CAKTO_SECRET&&CAKTO_PRODUTO&&new URL(CAKTO_LINK).origin==='https://pay.cakto.com.br')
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
  if(path==='/admin')return res.setHeader('Content-Type','text/html;charset=utf-8').end("<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Portaria · Dona Zefa</title><link rel=\"stylesheet\" href=\"/estilo.css\">\n<style>\nmain{max-width:1150px;padding-top:25px}article{text-align:left;margin-bottom:18px;overflow-wrap:anywhere}button,select,input{font-size:17px;width:auto;max-width:100%;padding:10px;margin:4px}button{background:#ffcf55}article img{width:120px;height:100px;float:right;margin:5px}article{display:flow-root}p{margin:10px 0}a{color:teal}#sync{color:#007565}\n</style>\n<main><a href=\"/\">← Site da Dona Zefa</a><h2>Portaria</h2>\n<p id=\"sync\" role=\"status\">Buscando pedidos…</p>\n<input id=\"q\" placeholder=\"Nome, @ ou apê\" aria-label=\"Pesquisar\">\n<select id=\"f\" aria-label=\"Filtrar\"><option value=\"\">Todos</option><option>conferir</option><option>seguidor</option><option>selecionado</option><option>recusado</option><option>pendente</option><option>pago</option><option>gratuito</option></select>\n<button id=\"export\">Baixar para o ChatGPT</button><button id=\"refresh\">Atualizar</button>\n<small>A lista atualiza a cada 3 segundos. O arquivo JSON inclui apenas os pedidos filtrados, sem @, fotos ou códigos de venda. Confira nomes e observações antes de compartilhar.</small>\n<div id=\"list\"></div></main>\n<script>\nconst $=s=>document.querySelector(s)\nlet rows=[],visible=[],last='',busy=false\nfunction render(){\n visible=rows.filter(p=>(!$('#f').value||[p.etapa,p.estado].includes($('#f').value))&&[p.nome,p.perfil,p.ape,p.id].join(' ').toLowerCase().includes($('#q').value.toLowerCase()))\n $('#list').replaceChildren()\n if(!visible.length)$('#list').textContent='Nenhum pedido encontrado.'\n for(const p of visible){\n const card=document.createElement('article')\n function add(tag,txt){const el=document.createElement(tag);el.textContent=txt;card.append(el);return el}\n if(p.foto){\n const link=add('a','');link.href='/admin/foto/'+p.id;link.download='ape-'+(p.ape||p.id)+'.jpg'\n const img=new Image();img.src=link.href;img.alt='Baixar foto';img.loading='lazy';link.append(img)\n }\n add('strong',(p.ape?'Apê '+p.ape:'Pedido antigo')+' · '+p.nome)\n if(p.perfil){const a=add('a',' @'+p.perfil);a.href='https://www.instagram.com/'+p.perfil+'/';a.target='_blank';a.rel='noreferrer'}\n add('p',(p.simulado?'TESTE · ':'')+p.etapa+' · '+p.estado+' · '+(p.centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}))\n if(p.config){\n const c=p.config\n add('p',c.ambiente+' · parede '+c.cor+' · objeto '+c.item+(p.foto?' · foto em '+c.local:''))\n add('p',c.nota)\n }\n add('small',new Date(p.criado.replace(' ','T')+'Z').toLocaleString('pt-BR')+' · '+p.id+(p.venda?' · Cakto '+p.venda:''))\n function action(label,etapa){\n add('button',label).onclick=async()=>{\n if(etapa==='recusado'&&!confirm('Recusar e liberar a vaga? O histórico será mantido.'))return\n try{\n const r=await fetch('/admin/revisar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:p.id,etapa})})\n if(!r.ok)alert((await r.json()).erro)\n await refresh()\n }catch{alert('Falha ao atualizar. Confira a conexão.')}\n }}\n if(p.etapa!=='recusado'){\n if(p.etapa==='conferir')action('Confirmar seguidor','seguidor')\n else action('Voltar à conferência','conferir')\n if(p.etapa==='seguidor'&&['gratuito','pago'].includes(p.estado))action('Selecionar para o vídeo','selecionado')\n if(p.estado!=='pago')action('Recusar e liberar','recusado')\n }else if(p.estado==='pago')add('p','Pagamento recebido após a recusa. Revise a venda na Cakto.')\n $('#list').append(card)\n }\n}\nasync function refresh(){\n if(busy)return\n busy=true\n try{\n const r=await fetch('/admin/lista')\n if(!r.ok)throw Error()\n const data=await r.text()\n if(last!==data){rows=JSON.parse(data);render();last=data}\n $('#sync').textContent=rows.length+' pedidos · atualizado às '+new Date().toLocaleTimeString('pt-BR')\n }catch{$('#sync').textContent='Sem conexão. Tentando novamente…'}finally{busy=false}\n}\n$('#q').oninput=$('#f').onchange=render\n$('#refresh').onclick=refresh\n$('#export').onclick=()=>{\n const a=document.createElement('a')\n a.href=URL.createObjectURL(new Blob([JSON.stringify(visible.map(({perfil,venda,id,...p})=>p),null,2)],{type:'application/json'}))\n a.download='pedidos-zefa.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)\n}\nrefresh();setInterval(refresh,3000)\n</script></html>\r\n")
  if(path==='/opcoes')return out(200,{vagas:await db.vagas(),instagram:INSTAGRAM,cobrar})
  if(path==='/admin/lista')return out(200,await db.listar())
  if(path.startsWith('/admin/foto/')){
   const img=await db.foto(path.slice(12))
   if(img){res.setHeader('Content-Type','image/jpeg');return res.end(Buffer.from(img))}
  }
 }
 if(req.method==='POST'&&req.headers['content-type']?.split(';')[0]==='application/json'){
  if(path!=='/cakto'&&req.headers.origin!==origin)return out(403)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>2810000)return out(413)}
  const body=JSON.parse(raw)
  if(path==='/cakto'){
   const t=req.headers['x-cakto-timestamp']
   if(!cobrar||!/^\d+$/.test(t)||Math.abs(Date.now()/1000-Number(t))>300||!igual(body.secret,CAKTO_SECRET)||!igual(req.headers['x-cakto-signature'],'v1='+createHmac('sha256',CAKTO_SECRET).update(t+'.'+raw).digest('hex')))return out(403)
   if(String(body.data?.product?.id)===CAKTO_PRODUTO)await db.evento(body.event,body.data)
   return out(200,{ok:true})
  }
  if(path==='/admin/revisar'){await db.revisar(body.id,body.etapa);return out(200,{ok:true})}
  if(path==='/pedidos'){
   if(!token)return out(400,{erro:'Ative os cookies e recarregue a página.'})
   const p=await db.salvar(body,!INSTAGRAM||!!body.config&&!cobrar,createHash('sha256').update(token).digest('hex'))
   if(p.centavos&&cobrar){const url=new URL(CAKTO_LINK);url.searchParams.set('sck',p.id);p.link=url.href}
   return out(201,p)
  }
 }
 out(404)
 }catch(e){if(path==="/cakto")return out(500);out(400,{erro:e.code||e instanceof SyntaxError||e.name!=='Error'?'Não foi possível salvar. Confira os dados.':e.message})}
}