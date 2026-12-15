import {createHash} from 'node:crypto'
import dados from './enderecos.json' with {type:'json'}
export function chave(texto){
 return createHash('sha256').update(texto.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ')).digest('hex')
}
export function guia(valor,modo='perfil'){
 if(typeof valor!=='string'||!valor.trim()||valor.length>80)return []
 const perfil=modo==='perfil'
 return dados[chave((perfil?'@':'nome:')+valor.trim().replace(/^@/,''))]??[]
}
