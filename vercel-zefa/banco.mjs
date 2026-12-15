import {guia} from './guia.mjs'
import {calcular} from './extras.mjs'
import {randomUUID} from 'node:crypto'

export async function abrir(adapter){
 const client=adapter??(await import('@libsql/client/web')).createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN})
 const db={prepare:sql=>{
 const run=(...args)=>client.execute({sql,args})
 return {run,all:async(...args)=>(await run(...args)).rows,get:async(...args)=>(await run(...args)).rows[0]}
 },close:()=>client.close()}
 await client.executeMultiple(`CREATE TABLE IF NOT EXISTS pedidos(id TEXT PRIMARY KEY,nome TEXT NOT NULL,imagem BLOB,centavos INTEGER NOT NULL,estado TEXT NOT NULL,criado TEXT DEFAULT CURRENT_TIMESTAMP,navegador TEXT,ape INTEGER,perfil TEXT,config TEXT,etapa TEXT DEFAULT 'conferir',venda TEXT,simulado INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS pix(pedido TEXT PRIMARY KEY,referencia TEXT UNIQUE NOT NULL,animal BLOB,link TEXT NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS vaga ON pedidos(ape) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS dispositivo ON pedidos(navegador) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS comprador ON pedidos(perfil) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS transacao ON pedidos(venda);`)
 async function vagas(){
  const usados=new Set((await db.prepare("SELECT ape FROM pedidos WHERE etapa!='recusado' AND ape IS NOT NULL").all()).map(x=>x.ape))
  const livres=[]
  for(let andar=185;;andar++){
   const a=andar*100+1
   for(const n of [a,a+1,a+2])if(!usados.has(n))livres.push(n)
   if(andar>=Math.floor(Math.max(18500,...usados)/100)&&livres.length)return livres
  }
 }
 return {vagas,
 consultar:async perfil=>db.prepare("SELECT ape FROM pedidos WHERE perfil=? AND etapa!='recusado' AND simulado=0").get(perfil),
 async salvar({nome,perfil,ape,confirmou,termos,config=null,quadro=null,pet=null},checkout,navegador=null){
  if(termos!==true)throw Error('Leia e aceite os termos de participação.')
  if(typeof nome!=='string'||!nome.trim()||nome.length>40||/\p{Cc}/u.test(nome))throw Error('Confira o nome.')
  if(typeof perfil==='string')perfil=perfil.trim()
  if(navegador&&(await db.prepare("SELECT id FROM pedidos WHERE navegador=? AND etapa!='recusado'").get(navegador)))throw Error('Este navegador já tem uma reserva ativa.')
  if(typeof perfil!=='string'||!/^@?[a-z0-9_.]{1,30}$/i.test(perfil)||confirmou!==true)throw Error('Confira o Instagram e confirme a regra.')
  perfil=perfil.replace(/^@/,'').toLowerCase()
  const atual=guia(perfil)[0]
  if(atual)throw Error('Esse perfil já aparece no guia. Apê '+atual[0]+'. Para corrigir, fale com @prediodazefaa.')
  if(!(await vagas()).includes(ape))throw Error('Esse apê acabou de ser reservado. Escolha outro.')
  if((await db.prepare("SELECT id FROM pedidos WHERE perfil=? AND etapa!='recusado'").get(perfil)))throw Error('Este Instagram já tem uma reserva.')
  const {centavos,imagem,animal,detalhes}=calcular(config,quadro,pet)
  const id=randomUUID(),estado=centavos?'pendente':'gratuito'
  const pix=centavos?await checkout(centavos):null
  const writes=[{sql:'INSERT INTO pedidos(id,nome,imagem,centavos,estado,ape,perfil,config,simulado,navegador) VALUES(?,?,?,?,?,?,?,?,?,?)',args:[id,nome.trim(),imagem,centavos,estado,ape,perfil,detalhes,0,navegador]}]
  if(pix)writes.push({sql:'INSERT INTO pix(pedido,referencia,animal,link) VALUES(?,?,?,?)',args:[id,pix.reference,animal,pix.link]})
  await client.batch(writes,'write')
  return {id,centavos,estado,ape,link:pix?.link}
 },
 async confirmarPix(reference,id,amount){
  const r=await db.prepare("UPDATE pedidos SET venda=?,estado='pago' WHERE id=(SELECT pedido FROM pix WHERE referencia=?) AND estado='pendente' AND centavos=? AND venda IS NULL AND simulado=0").run('livepix:'+id,reference,amount)
  return r.rowsAffected===1
 },
 pet:async id=>(await db.prepare('SELECT animal FROM pix WHERE pedido=?').get(id))?.animal,
 acompanhar:async hash=>db.prepare("SELECT ape,centavos,estado,CASE WHEN estado='pendente' THEN link END AS link FROM pedidos LEFT JOIN pix ON pedido=id WHERE navegador=? AND etapa!='recusado'").get(hash),
 listar:async()=>(await db.prepare('SELECT id,nome,centavos,estado,criado,ape,perfil,config,etapa,venda,simulado,imagem IS NOT NULL AS foto,EXISTS(SELECT 1 FROM pix WHERE pedido=pedidos.id) AS live FROM pedidos ORDER BY rowid DESC').all()).map(x=>({...x,config:JSON.parse(x.config)})),
 foto:async id=>(await db.prepare('SELECT imagem FROM pedidos WHERE id=?').get(id))?.imagem,
 async revisar(id,etapa){
  if(!['seguidor','recusado','selecionado','conferir'].includes(etapa))throw Error()
  const p=(await db.prepare('SELECT * FROM pedidos WHERE id=?').get(id))
  if(!p||p.etapa==='recusado'||(etapa==='selecionado'&&(p.etapa!=='seguidor'||!['gratuito','pago'].includes(p.estado)))||(etapa==='recusado'&&p.estado==='pago'))throw Error('Confira o pagamento e o seguidor primeiro.')
  await db.prepare('UPDATE pedidos SET etapa=? WHERE id=? AND etapa=? AND estado=?').run(etapa,id,p.etapa,p.estado)
 },
 async evento(event,d){
  const estado=new Map([['purchase_approved','pago'],['refund','estornado'],['chargeback','contestado']]).get(event)
  if(!estado||!d.id||typeof d.id!=='string')return false
  const p=(await db.prepare('SELECT * FROM pedidos WHERE venda=? OR id=? ORDER BY venda IS NOT NULL DESC LIMIT 1').get(d.id,d.sck??''))
  if(!p||p.simulado||p.centavos!==700||(p.venda&&p.venda!==d.id))return false
  if(estado==='pago'&&(d.status!=='paid'||d.amount!==7||d.currency!=='BRL'||p.id!==d.sck||p.estado!=='pendente'))return false
  await db.prepare("UPDATE pedidos SET venda=?,estado=?,etapa=CASE WHEN etapa='selecionado' AND ?!='pago' THEN 'seguidor' ELSE etapa END WHERE id=?").run(d.id,estado,estado,p.id)
  return true
 },fechar:()=>db.close()}
}

