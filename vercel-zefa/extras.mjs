function foto(value){
 if(typeof value!=='string'||value.length>1350000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value))throw Error('Escolha uma foto válida para cada extra.')
 const buf=Buffer.from(value.slice(23),'base64')
 if(buf.length<100||buf.readUIntBE(0,3)!==0xffd8ff||buf.readUInt16BE(buf.length-2)!==0xffd9)throw Error('Imagem inválida.')
 return buf
}
export function calcular(config,quadro,pet){
 if(config==null)return {centavos:0,detalhes:null,imagem:null,animal:null}
 const {extras,ambiente,cor,item,local,nota}=config
 const permitidos=['Pet','Quadro','Parede','Objeto','Cômodo']
 if(!Array.isArray(extras)||!extras.length||new Set(extras).size!==extras.length||extras.some(x=>!permitidos.includes(x)))throw Error('Confira os extras.')
 const tem=x=>extras.includes(x)
 const sala=tem('Cômodo')?ambiente:'Sala'
 const movel={Sala:'Sofá',Quarto:'Cama',Cozinha:'Mesa'}[sala]
 if(!['Sala','Quarto','Cozinha'].includes(sala)||typeof nota!=='string'||nota.length>300||
   (tem('Parede')&&(typeof cor!=='string'||!/^#[a-f0-9]{6}$/i.test(cor)))||
   (tem('Objeto')&&!['Gato','Urso','Planta','Bola','Flores'].includes(item))||
   (tem('Quadro')&&!['Parede',movel].includes(local)))throw Error('Confira a decoração.')
 return {centavos:100*extras.length,imagem:tem('Quadro')?foto(quadro):null,animal:tem('Pet')?foto(pet):null,
  detalhes:JSON.stringify({extras,ambiente:sala,cor:tem('Parede')?cor:'original',item:tem('Objeto')?item:'Nenhum',local:tem('Quadro')?local:null,nota})}
}
