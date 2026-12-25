/* Qualidade da foto (offline, sem bibliotecas): avisa quando a foto saiu tremida/desfocada ou escura.
   QualFoto.avaliar(blob) -> {nitidez, brilho, tremida, escura}
   QualFoto.checar(blob,{refazer}) -> Promise<boolean>  true = usar a foto; false = o usuário vai tirar outra (refazer() é chamado no toque) */
"use strict";
(function(G){
function carregar(blob){
  if(G.createImageBitmap)return createImageBitmap(blob).catch(()=>viaImg(blob));
  return viaImg(blob)}
function viaImg(blob){return new Promise((res,rej)=>{const u=URL.createObjectURL(blob),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);res(i)};i.onerror=()=>{URL.revokeObjectURL(u);rej(new Error("img"))};i.src=u})}
function cinza(img,lado){
  const W0=img.naturalWidth||img.width,H0=img.naturalHeight||img.height,s=Math.min(1,lado/Math.max(W0,H0));
  const w=Math.max(8,Math.round(W0*s)),h=Math.max(8,Math.round(H0*s)),c=document.createElement("canvas");c.width=w;c.height=h;
  const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(img,0,0,w,h);const d=x.getImageData(0,0,w,h).data,g=new Float32Array(w*h);
  for(let i=0,j=0;j<g.length;i+=4,j++)g[j]=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];return{g,w,h}}
/* energia de detalhe fino: média dos 10% maiores |Laplaciano| na parte central (onde fica o assunto) */
function detalhe(o){const{g,w,h}=o,x0=Math.round(w*.12),x1=Math.round(w*.88),y0=Math.round(h*.12),y1=Math.round(h*.88),v=[];
  for(let y=Math.max(1,y0);y<Math.min(h-1,y1);y++)for(let x=Math.max(1,x0);x<Math.min(w-1,x1);x++){const i=y*w+x;v.push(Math.abs(4*g[i]-g[i-1]-g[i+1]-g[i-w]-g[i+w]))}
  v.sort((a,b)=>b-a);const n=Math.max(1,Math.floor(v.length*.1));let s=0;for(let i=0;i<n;i++)s+=v[i];return s/n}
async function avaliar(blob){
  const img=await carregar(blob);
  const a=cinza(img,1024),b=cinza(img,384);
  let soma=0;for(const v of a.g)soma+=v;const brilho=soma/a.g.length;
  const fino=detalhe(a),grosso=detalhe(b);
  /* foto nítida: o detalhe aparece também na escala fina; tremida: só na escala grossa */
  const nitidez=grosso>6?fino/grosso:1;
  if(img.close)try{img.close()}catch(e){}
  return{nitidez:+nitidez.toFixed(3),fino:+fino.toFixed(1),grosso:+grosso.toFixed(1),brilho:Math.round(brilho),
    tremida:grosso>12&&(nitidez<0.21||fino<6),escura:brilho<32}}
const CSS=`.qf{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px;padding-bottom:calc(env(safe-area-inset-bottom) + 16px);font-family:var(--f-body,system-ui,sans-serif)}
.qf-c{width:100%;max-width:420px;background:#14171a;color:#fff;border-radius:20px;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.1)}
.qf-c b{display:block;font-size:1.05rem;margin-bottom:6px}.qf-c p{margin:0 0 14px;font-size:.92rem;opacity:.85;line-height:1.35}
.qf-c img{width:100%;max-height:34vh;object-fit:contain;border-radius:12px;background:#000;margin-bottom:12px}
.qf-b{display:flex;gap:10px}.qf-b button{flex:1;height:48px;border-radius:14px;border:0;font:700 15px var(--f-body,system-ui,sans-serif)}
.qf-b .qf-1{background:var(--accent,#3dffa0);color:#04140c}.qf-b .qf-2{background:rgba(255,255,255,.12);color:#fff}`;
function estilo(){if(document.getElementById("qfCss"))return;const s=document.createElement("style");s.id="qfCss";s.textContent=CSS;document.head.append(s)}
async function checar(blob,o){o=o||{};let r;try{r=await avaliar(blob)}catch(e){return true}
  if(!r.tremida&&!r.escura)return true;estilo();
  const t=r.tremida&&r.escura?"A foto ficou escura e tremida":r.tremida?"A foto ficou tremida ou fora de foco":"A foto ficou escura";
  const dica=r.escura?"Procure mais luz (ou acenda a luz do ambiente) e segure firme ao tocar.":"Apoie os cotovelos, espere o foco e toque devagar. Para notas, encha a tela com o papel.";
  return new Promise(res=>{const el=document.createElement("div");el.className="qf";const u=URL.createObjectURL(blob);
    el.innerHTML=`<div class="qf-c" role="dialog" aria-modal="true"><b>⚠️ ${t}</b><p>${dica}</p><img alt=""><div class="qf-b"><button class="qf-1">Tirar outra</button><button class="qf-2">Usar assim</button></div></div>`;
    el.querySelector("img").src=u;document.body.append(el);
    const fim=v=>{el.remove();URL.revokeObjectURL(u);res(v)};
    el.querySelector(".qf-1").onclick=()=>{fim(false);if(o.refazer)try{o.refazer()}catch(e){}};
    el.querySelector(".qf-2").onclick=()=>fim(true)})}
G.QualFoto={avaliar,checar};
})(window);
