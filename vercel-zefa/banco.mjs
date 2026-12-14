import {randomUUID} from 'node:crypto'
import {createClient} from '@libsql/client/web'
export async function abrir(){
 const client=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN})
 const db={prepare:sql=>{
 const run=(...args)=>client.execute({sql,args})
 return {run,all:async(...args)=>(await run(...args)).rows,get:async(...args)=>(await run(...args)).rows[0]}
 },close:()=>client.close()}
 await client.executeMultiple(`CREATE TABLE IF NOT EXISTS pedidos(id TEXT PRIMARY KEY,nome TEXT NOT NULL,imagem BLOB,centavos INTEGER NOT NULL,estado TEXT NOT NULL,criado TEXT DEFAULT CURRENT_TIMESTAMP,navegador TEXT,ape INTEGER,perfil TEXT,config TEXT,etapa TEXT DEFAULT 'conferir',venda TEXT,simulado INTEGER DEFAULT 0);
 CREATE UNIQUE INDEX IF NOT EXISTS vaga ON pedidos(ape) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS dispositivo ON pedidos(navegador) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS comprador ON pedidos(perfil) WHERE etapa!='recusado';
 CREATE UNIQUE INDEX IF NOT EXISTS transacao ON pedidos(venda);`)
 async function vagas(){
  const usados=new Set((await db.prepare("SELECT ape FROM pedidos WHERE etapa!='recusado' AND ape IS NOT NULL").all()).map(x=>x.ape))
  const livres=[]
  for(let andar=4;;andar++){
   const a=andar*100+2
   for(const n of [a,a+1])if(!usados.has(n))livres.push(n)
   if(andar>=Math.floor(Math.max(400,...usados)/100)&&livres.length)return livres
  }
 }
 return {vagas,
 async salvar({nome,perfil,ape,confirmou,config=null,quadro=null},simulado=false,navegador=null){
  if(typeof nome!=='string'||!nome.trim()||nome.length>40||/\p{Cc}/u.test(nome))throw Error('Confira o nome.')
  if(typeof perfil==='string')perfil=perfil.trim()
  if(navegador&&(await db.prepare("SELECT id FROM pedidos WHERE navegador=? AND etapa!='recusado'").get(navegador)))throw Error('Este navegador já tem uma reserva ativa.')
  if(typeof perfil!=='string'||!/^@?[a-z0-9_.]{1,30}$/i.test(perfil)||confirmou!==true)throw Error('Confira o Instagram e confirme a regra.')
  perfil=perfil.replace(/^@/,'').toLowerCase()
  if(!(await vagas()).includes(ape))throw Error('Esse apê acabou de ser reservado. Escolha outro.')
  if((await db.prepare("SELECT id FROM pedidos WHERE perfil=? AND etapa!='recusado'").get(perfil)))throw Error('Este Instagram já tem uma reserva.')
  let imagem=null
  if(config!==null){
   const {ambiente,cor,item,local,nota}=config
   if(!['Sala','Quarto','Cozinha'].includes(ambiente)||!/^#[a-f0-9]{6}$/i.test(cor)||!['Nenhum','Gato','Urso','Planta','Bola','Flores'].includes(item)||!['Parede','Sofá','Cama','Mesa'].includes(local)||typeof nota!=='string'||nota.length>300)throw Error('Confira a decoração.')
   config=JSON.stringify({ambiente,cor,item,local,nota})
   if(quadro!==null){
    if(typeof quadro!=='string'||quadro.length>2800000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(quadro))throw Error('Imagem inválida.')
    imagem=Buffer.from(quadro.slice(23),'base64')
    if(imagem.length<100||imagem.readUIntBE(0,3)!==0xffd8ff||imagem.readUInt16BE(imagem.length-2)!==0xffd9)throw Error('Imagem inválida.')
   }
  }
  const id=randomUUID(),centavos=config?700:0,estado=config?'pendente':'gratuito'
  await db.prepare('INSERT INTO pedidos(id,nome,imagem,centavos,estado,ape,perfil,config,simulado,navegador) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,nome.trim(),imagem,centavos,estado,ape,perfil,config,+simulado,navegador)
  return {id,centavos,estado,ape}
 },
 listar:async()=>(await db.prepare('SELECT id,nome,centavos,estado,criado,ape,perfil,config,etapa,venda,simulado,imagem IS NOT NULL AS foto FROM pedidos ORDER BY rowid DESC').all()).map(x=>({...x,config:JSON.parse(x.config)})),
 foto:async id=>(await db.prepare('SELECT imagem FROM pedidos WHERE id=?').get(id))?.imagem,
 async revisar(id,etapa){
  if(!['seguidor','recusado','selecionado','conferir'].includes(etapa))throw Error()
  const p=(await db.prepare('SELECT * FROM pedidos WHERE id=?').get(id))
  if(!p||p.etapa==='recusado'||(etapa==='selecionado'&&(p.etapa!=='seguidor'||!['gratuito','pago'].includes(p.estado)))||(etapa==='recusado'&&p.estado==='pago'))throw Error('Confira o pagamento e o seguidor primeiro.')
  await db.prepare('UPDATE pedidos SET etapa=? WHERE id=?').run(etapa,id)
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
