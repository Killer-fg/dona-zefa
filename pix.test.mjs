import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {calcular} from './extras.mjs'
import {abrir} from './banco.mjs'
const foto='data:image/jpeg;base64,'+Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(150),Buffer.from([255,217])]).toString('base64')
const config={extras:['Pet','Quadro'],local:'Parede',nota:'Cachorro caramelo'}
test('Preço e imagens obrigatórias',()=>{
 assert.equal(calcular(null).centavos,0)
 assert.equal(calcular({...config,extras:['Pet']},null,foto).centavos,100)
 assert.equal(calcular({...config,extras:['Quadro']},foto).centavos,100)
 assert.equal(calcular({...config,extras:['Pet','Quadro','Objeto','Parede','Cômodo'],item:'Urso',cor:'#abcdef',ambiente:'Quarto'},foto,foto).centavos,500)
 assert.throws(()=>calcular(config,null,foto))
 assert.throws(()=>calcular({...config,extras:['Pet','Pet']},null,foto))
})
test('Pix só confirma com valor e referência corretos, uma vez',async()=>{
 const sql=new DatabaseSync(':memory:')
 const execute=({sql:q,args})=>{
  const stmt=sql.prepare(q)
  if(stmt.columns().length)return {rows:stmt.all(...args)}
  return {rowsAffected:stmt.run(...args).changes}
 }
 const db=await abrir({execute,executeMultiple:q=>sql.exec(q),batch:xs=>xs.map(execute),close:()=>sql.close()})
 assert.deepEqual(await db.vagas(),[30401,30402,30403])
 await assert.rejects(db.salvar({perfil:'teste',nome:'Teste',confirmou:true,ape:30401}),/termos/)
 const p=await db.salvar({nome:'Ana',perfil:'ana',confirmou:true,termos:true,ape:30401,config,quadro:foto,pet:foto,centavos:1},async amount=>{
  assert.equal(amount,200)
  return {reference:'ref',link:'https://checkout.livepix.gg/test'}
 },'cookie')
 assert.equal((await db.acompanhar('cookie')).estado,'pendente')
 assert.ok(await db.pet(p.id))
 assert.ok(await db.foto(p.id))
 assert.equal(await db.confirmarPix('ref','123',100),false)
 assert.equal(await db.confirmarPix('outra','123',200),false)
 assert.equal(await db.confirmarPix('ref','123',200),true)
 assert.equal(await db.confirmarPix('ref','123',200),false)
 assert.equal((await db.listar())[0].estado,'pago')
 assert.equal((await db.acompanhar('cookie')).link,null)
 db.fechar()
})
test('LivePix confere a transação na API antes de confirmar',async t=>{
 Object.assign(process.env,{LIVEPIX_CLIENT_ID:'cliente',LIVEPIX_CLIENT_SECRET:'teste',LIVEPIX_USER_ID:'conta',ORIGEM:'https://teste.invalid'})
 const {checkout,receber}=await import('./livepix.mjs')
 const id='a'.repeat(24)
 const evento={clientId:'cliente',userId:'conta',event:'new',resource:{id,type:'payment'}}
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'test',expires_in:600})
  if(init.method==='POST'){
   assert.equal(JSON.parse(init.body).amount,200)
   return Response.json({data:{reference:'ref',redirectUrl:'https://checkout.livepix.gg/abc'}})
  }
  assert.ok(url.endsWith('/payments/'+id))
  return Response.json({data:{id,reference:'ref',amount:200,currency:'BRL',proof:'pix'}})
 })
 assert.equal((await checkout(200)).reference,'ref')
 assert.equal(await receber({...evento,userId:'outra'},{}),false)
 assert.equal(await receber(evento,{confirmarPix:(r,i,a)=>r==='ref'&&i===id&&a===200}),true)
})
import {guia} from './guia.mjs'
import enderecos from './enderecos.json' with {type:'json'}
test('Guia do episódio 4 inclui os quartos e os 907 endereços',()=>{
 const locais=new Set(Object.values(enderecos).flat().map(r=>r[0]))
 assert.equal(locais.size,907)
 assert.ok(locais.has('101 · Q22'))
 assert.ok(locais.has('30303'))
 assert.ok(!locais.has('30401'))
 assert.deepEqual(guia(''),[])
})
