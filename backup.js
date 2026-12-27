/* Backup completo do app: um arquivo .zip com todos os registros, as fotos e os ajustes deste aparelho.
   Restaurar só acrescenta o que falta: nada que já está no aparelho é apagado ou substituído.
   Tudo acontece no aparelho, sem internet. Arquivo igual em todos os apps; cada um chama Backup.montar({...}). */
"use strict";
const Backup=(()=>{
const FORMATO=1,enc=new TextEncoder(),dec=new TextDecoder();
const pad=n=>String(n).padStart(2,"0");
const hoje=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
const dataHora=iso=>{const d=new Date(iso);return isNaN(d)?"":`${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} às ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const tamanho=b=>b<1048576?`${Math.max(1,Math.round(b/1024))} KB`:`${(b/1048576).toFixed(1).replace(".",",")} MB`;
class Aviso extends Error{} // mensagem que pode ser mostrada para a pessoa

/* ---------- .zip sem compressão (as fotos já são comprimidas) ---------- */
const TAB=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=TAB[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
/* Junta aos poucos: cada arquivo vira um Blob, para não segurar todas as fotos na memória do iPhone */
function novoZip(){
  const partes=[],central=[];let pos=0,n=0;
  const d=new Date(),hora=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),data=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  return{
    add(nome,bytes){const nm=enc.encode(nome),crc=crc32(bytes),t=bytes.length,h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46));
      h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,hora,true);h.setUint16(12,data,true);
      h.setUint32(14,crc,true);h.setUint32(18,t,true);h.setUint32(22,t,true);h.setUint16(26,nm.length,true);
      partes.push(new Blob([h.buffer,nm,bytes]));
      c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,hora,true);c.setUint16(14,data,true);
      c.setUint32(16,crc,true);c.setUint32(20,t,true);c.setUint32(24,t,true);c.setUint16(28,nm.length,true);c.setUint32(42,pos,true);
      central.push(c.buffer,nm);pos+=30+nm.length+t;n++},
    fim(){const t=central.reduce((s,x)=>s+(x.byteLength),0),e=new DataView(new ArrayBuffer(22));
      e.setUint32(0,0x06054b50,true);e.setUint16(8,n,true);e.setUint16(10,n,true);e.setUint32(12,t,true);e.setUint32(16,pos,true);
      return new Blob([...partes,...central,e.buffer],{type:"application/zip"})}
  };
}
const NAO_E=()=>new Aviso("Este arquivo não é um backup deste app.");
const DANIFICADO=()=>new Aviso("O arquivo de backup está incompleto ou danificado. Nada foi alterado neste aparelho.");
async function abrirZip(arq){
  const ler=async(a,b)=>new Uint8Array(await arq.slice(a,b).arrayBuffer());
  const ini=Math.max(0,arq.size-65557),fim=await ler(ini,arq.size),v=new DataView(fim.buffer);let e=fim.length-22;
  while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw NAO_E();
  const n=v.getUint16(e+10,true),tc=v.getUint32(e+12,true),oc=v.getUint32(e+16,true);
  const cb=await ler(oc,oc+tc),c=new DataView(cb.buffer),m=new Map();
  try{for(let i=0,p=0;i<n;i++){if(c.getUint32(p,true)!==0x02014b50)throw 0;
    const nl=c.getUint16(p+28,true),nome=dec.decode(cb.subarray(p+46,p+46+nl));
    m.set(nome,{modo:c.getUint16(p+10,true),crc:c.getUint32(p+16,true),t:c.getUint32(p+20,true),pos:c.getUint32(p+42,true)});
    p+=46+nl+c.getUint16(p+30,true)+c.getUint16(p+32,true)}}catch(x){throw DANIFICADO()}
  return{tem:k=>m.has(k),async bytes(k){const x=m.get(k);if(!x)throw DANIFICADO();
    if(x.modo!==0)throw new Aviso("Este .zip foi compactado de novo por outro programa. Use o arquivo original do backup.");
    const h=new DataView((await ler(x.pos,x.pos+30)).buffer);if(h.byteLength<30||h.getUint32(0,true)!==0x04034b50)throw DANIFICADO();
    const a=x.pos+30+h.getUint16(26,true)+h.getUint16(28,true),b=await ler(a,a+x.t);if(b.length!==x.t||crc32(b)!==x.crc)throw DANIFICADO();return b}};
}

/* ---------- Banco do app ---------- */
const pedido=q=>new Promise((ok,err)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>err(q.error)});
const fecha=t=>new Promise((ok,err)=>{t.oncomplete=()=>ok();t.onerror=t.onabort=()=>err(t.error||new Error("gravação interrompida"))});
async function abrirBanco(cfg){ // o app já criou o banco ao abrir; aqui ele nunca é criado nem mudado
  const q=indexedDB.open(cfg.banco);q.onupgradeneeded=()=>q.transaction.abort();
  const d=await pedido(q);for(const s of cfg.tabelas)if(!d.objectStoreNames.contains(s)){d.close();throw new Error("tabela "+s)}return d}
const chaves=(d,s)=>pedido(d.transaction(s).objectStore(s).getAllKeys());
const valor=(d,s,k)=>pedido(d.transaction(s).objectStore(s).get(k));

/* ---------- Ajustes (localStorage) ---------- */
function lerAjustes(cfg){const o={};for(const k of cfg.ajustes){try{const v=localStorage.getItem(cfg.prefixo+k);if(v!=null)o[k]=v}catch(e){}}return o}
function juntarAjustes(cfg,novos){let n=0;
  for(const k of cfg.ajustes){const v=novos&&novos[k];if(typeof v!=="string")continue;
    try{const at=localStorage.getItem(cfg.prefixo+k);
      if(at==null||at===""){localStorage.setItem(cfg.prefixo+k,v);n++;continue}
      // listas e cadastros: entra só o que falta (ex.: nomes por CNPJ)
      const a=JSON.parse(at),b=JSON.parse(v);let r=null;
      if(Array.isArray(a)&&Array.isArray(b)){const t=new Set(a.map(x=>JSON.stringify(x))),f=b.filter(x=>!t.has(JSON.stringify(x)));if(f.length)r=[...a,...f]}
      else if(a&&b&&typeof a==="object"&&typeof b==="object"&&!Array.isArray(a)&&!Array.isArray(b)){const f=Object.keys(b).filter(x=>!(x in a)||a[x]==="");if(f.length){r={...a};for(const x of f)r[x]=b[x]}}
      if(r){localStorage.setItem(cfg.prefixo+k,JSON.stringify(r));n++}}catch(e){}}
  return n}

/* ---------- Fazer backup ---------- */
async function gerar(cfg,passo){
  const d=await abrirBanco(cfg);
  try{const z=novoZip(),reg={},total={};let arq=0,feitos=0,todos=0;const ks={};
    for(const s of cfg.tabelas){ks[s]=await chaves(d,s);todos+=ks[s].length}
    // fotos viram arquivos do .zip; o registro guarda só o nome do arquivo
    const solta=async v=>{
      if(v instanceof Blob){const nome=`arquivos/${pad(++arq)}.bin`;z.add(nome,new Uint8Array(await v.arrayBuffer()));return{$arquivo:nome,tipo:v.type||""}}
      if(Array.isArray(v)){const r=[];for(const x of v)r.push(await solta(x));return r}
      if(v&&typeof v==="object"&&Object.getPrototypeOf(v)===Object.prototype){const r={};for(const k in v)r[k]=await solta(v[k]);return r}
      return v};
    for(const s of cfg.tabelas){reg[s]=[];total[s]=ks[s].length;
      for(const k of ks[s]){reg[s].push([k,await solta(await valor(d,s,k))]);passo&&passo(++feitos/todos)}}
    const dados={formato:FORMATO,app:cfg.app,criadoEm:new Date().toISOString(),total,registros:reg,ajustes:lerAjustes(cfg)};
    z.add("backup.json",enc.encode(JSON.stringify(dados)));
    return{arquivo:new File([z.fim()],`Backup-${cfg.app.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9]+/g,"-")}-${hoje()}.zip`,{type:"application/zip"}),total}}
  finally{d.close()}
}

/* ---------- Restaurar ---------- */
async function abrir(cfg,arq){
  const z=await abrirZip(arq);if(!z.tem("backup.json"))throw NAO_E();
  let b;try{b=JSON.parse(dec.decode(await z.bytes("backup.json")))}catch(e){throw e instanceof Aviso?e:DANIFICADO()}
  if(!b||!b.registros||!b.app)throw NAO_E();
  if(b.app!==cfg.app)throw new Aviso(`Este backup é do app ${b.app}, não do ${cfg.app}.`);
  if(b.formato>FORMATO)throw new Aviso("Este backup foi feito numa versão mais nova. Abra o app com internet para atualizar e tente de novo.");
  const d=await abrirBanco(cfg);
  try{const falta={},ha={};
    for(const s of cfg.tabelas){const lista=b.registros[s]||[];if(!Array.isArray(lista))throw DANIFICADO();
      const t=new Set(await chaves(d,s));ha[s]=t.size;falta[s]=lista.filter(([k])=>!t.has(k))}
    // registro que já existe com outro código interno (ex.: a lista que vem com o app): usa o do aparelho
    const troca=cfg.mesmoRegistro?await cfg.mesmoRegistro(falta,s=>pedido(d.transaction(s).objectStore(s).getAll())):null;
    for(const s of cfg.tabelas)for(const [,v] of falta[s])(function ver(v){if(v&&typeof v==="object"){if(v.$arquivo){if(!z.tem(v.$arquivo))throw DANIFICADO()}else for(const k in v)ver(v[k])}})(v);
    return{z,b,falta,ha,troca}}
  finally{d.close()}
}
async function restaurar(cfg,p,passo){
  const d=await abrirBanco(cfg);
  try{const monta=async v=>{
      if(v&&typeof v==="object"){
        if(v.$arquivo)return new Blob([await p.z.bytes(v.$arquivo)],{type:v.tipo||"image/jpeg"});
        if(Array.isArray(v)){const r=[];for(const x of v)r.push(await monta(x));return r}
        const r={};for(const k in v)r[k]=await monta(v[k]);return r}
      return v};
    // fotos primeiro e registros por último: se parar no meio, nenhum registro fica sem a foto, e é só restaurar de novo
    const ordem=[...cfg.tabelas].sort((a,b)=>(b===cfg.fotos)-(a===cfg.fotos)),todos=ordem.reduce((s,t)=>s+p.falta[t].length,0);let n=0;
    for(const s of ordem)for(const [k,v] of p.falta[s]){const x=await monta(v),t=d.transaction(s,"readwrite"),o=t.objectStore(s),f=fecha(t);
      if(o.keyPath)o.put(x);else o.put(x,k);await f;passo&&passo(++n/todos)}
    juntarAjustes(cfg,p.b.ajustes);
    return n}
  finally{d.close()}
}

/* ---------- Tela ---------- */
const CSS=`.bk{font-size:.9rem}.bk p{margin:.5rem 0}.bk-b{display:flex;flex-wrap:wrap;gap:8px;margin:.6rem 0}
.bk button,.bk .bk-arq{font:inherit;font-weight:600;color:inherit;background:transparent;border:1px solid currentColor;border-radius:12px;min-height:44px;padding:10px 14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:1 1 140px;box-sizing:border-box;text-align:center;width:auto;margin:0}
.bk button:disabled{opacity:.5}.bk .bk-arq{position:relative;overflow:hidden}.bk .bk-arq input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}
.bk .bk-arq:focus-within{outline:2px solid currentColor;outline-offset:2px}.bk-m{font-weight:600}`;
const plural=(n,[um,varias])=>`${n.toLocaleString("pt-BR")} ${n===1?um:varias}`;
function montar(cfg){
  cfg={prefixo:"",ajustes:[],...cfg};const el=typeof cfg.onde==="string"?document.getElementById(cfg.onde):cfg.onde;if(!el)return;
  const st=document.createElement("style");st.textContent=CSS;document.head.append(st);
  const nova=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
  const box=nova("div","bk"),info=nova("p"),b1=nova("div","bk-b"),msg=nova("p","bk-m"),b2=nova("div","bk-b");
  msg.setAttribute("role","status");msg.hidden=b2.hidden=true;
  const fazer=nova("button","","Fazer backup"),arq=nova("label","bk-arq","Restaurar backup"),inp=nova("input");
  fazer.type="button";inp.type="file";inp.accept=".zip,application/zip";inp.setAttribute("aria-label","Escolher o arquivo de backup");arq.append(inp);b1.append(fazer,arq);
  box.append(nova("p","","Guarda num arquivo tudo o que está neste aparelho, com as fotos. Serve para trocar de celular ou se os dados forem apagados. Salve no iCloud ou em Arquivos."),info,b1,msg,b2);el.append(box);
  const diz=t=>{msg.textContent=t;msg.hidden=!t},acoes=(...l)=>{b2.replaceChildren(...l);b2.hidden=!l.length};
  const botao=(t,f)=>{const b=nova("button","",t);b.type="button";b.onclick=f;return b};
  const chave=cfg.prefixo+"backupEm:"+cfg.banco,ultimo=()=>{let v=null;try{v=localStorage.getItem(chave)}catch(e){}info.textContent=v?`Último backup: ${dataHora(v)}.`:"Nenhum backup feito neste aparelho ainda."};ultimo();
  const ocupa=v=>{fazer.disabled=inp.disabled=v};
  const contagem=t=>{const l=cfg.contar.filter(([s],i)=>!i||t[s]>0).map(([s,nome])=>plural(t[s]||0,nome));return l.join(" e ")};
  const erro=(e,t)=>{console.error(e);acoes();diz(e instanceof Aviso?e.message:e&&e.name==="QuotaExceededError"?"Não há espaço livre no aparelho. Libere espaço e tente de novo.":t)};
  const feito=()=>{try{localStorage.setItem(chave,new Date().toISOString())}catch(e){}ultimo();acoes();diz("Backup salvo. Confira se o arquivo está na pasta que você escolheu.")};
  async function salvar(f){
    const cel=/iphone|ipad|ipod|android/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
    if(cel&&navigator.canShare&&navigator.canShare({files:[f]})){
      try{await navigator.share({files:[f],title:f.name});return feito()}catch(e){if(e&&e.name==="AbortError")return;console.warn(e)}}
    const u=URL.createObjectURL(f),a=document.createElement("a");a.href=u;a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);feito()}
  fazer.onclick=async()=>{ocupa(true);acoes();diz("Preparando o backup…");
    try{const r=await gerar(cfg,p=>diz(`Preparando o backup… ${Math.round(p*100)}%`));
      // segundo toque: o iPhone só abre a tela de salvar logo depois de um toque
      diz(`Pronto: ${contagem(r.total)} (${tamanho(r.arquivo.size)}). Falta salvar o arquivo.`);acoes(botao("Salvar o arquivo",()=>salvar(r.arquivo)))}
    catch(e){erro(e,"Não consegui fazer o backup. Tente de novo.")}finally{ocupa(false)}};
  inp.onchange=async()=>{const f=inp.files&&inp.files[0];inp.value="";if(!f)return;ocupa(true);acoes();diz("Abrindo o backup…");
    try{const p=await abrir(cfg,f),falta={};for(const s of cfg.tabelas)falta[s]=p.falta[s].length;
      const de=`Backup de ${dataHora(p.b.criadoEm)}, com ${contagem(p.b.total||{})}.`;
      if(!cfg.tabelas.some(s=>falta[s])){juntarAjustes(cfg,p.b.ajustes);diz(`${de} Tudo o que está nele já está neste aparelho.`);return}
      diz(`${de} Vou acrescentar ${contagem(falta)}. Nada do que já está neste aparelho será apagado ou substituído.`);
      acoes(botao("Restaurar",async()=>{ocupa(true);acoes();diz("Restaurando…");
        try{await restaurar(cfg,p,q=>diz(`Restaurando… ${Math.round(q*100)}%`));if(cfg.depois)await cfg.depois(p.b);
          diz(`Restaurado: ${contagem(falta)}. Toque em Concluir para ver.`);acoes(botao("Concluir",()=>location.reload()))}
        catch(e){erro(e,"A restauração parou no meio. O que já estava no aparelho não mudou. Tente de novo com o mesmo arquivo.")}finally{ocupa(false)}}),
        botao("Cancelar",()=>{acoes();diz("")}))}
    catch(e){erro(e,"Não consegui abrir este arquivo.")}finally{ocupa(false)}};
}
return{montar,gerar,abrir,restaurar,Aviso};
})();
