/* QR mais teimoso: se a leitura normal falhar, tenta de novo com a imagem tratada
   (contraste esticado, preto-e-branco por região e recortes). Tudo no aparelho. */
"use strict";
(function(G){
function cv(img,max,rect){const W0=img.naturalWidth||img.width,H0=img.naturalHeight||img.height;rect=rect||[0,0,1,1];
  const sw=W0*rect[2],sh=H0*rect[3],s=Math.min(1,max/Math.max(sw,sh));const c=document.createElement("canvas");c.width=Math.max(1,Math.round(sw*s));c.height=Math.max(1,Math.round(sh*s));
  c.getContext("2d",{willReadFrequently:true}).drawImage(img,W0*rect[0],H0*rect[1],sw,sh,0,0,c.width,c.height);return c}
function gray(c){const d=c.getContext("2d").getImageData(0,0,c.width,c.height),p=d.data,g=new Uint8ClampedArray(c.width*c.height);
  for(let i=0,j=0;j<g.length;i+=4,j++)g[j]=(77*p[i]+150*p[i+1]+29*p[i+2])>>8;return{d,g,W:c.width,H:c.height}}
function rgba(o,f){const p=o.d.data;for(let j=0,i=0;j<o.g.length;j++,i+=4){const v=f(o.g[j],j);p[i]=p[i+1]=p[i+2]=v;p[i+3]=255}return p}
function esticar(o){const h=new Uint32Array(256);for(const v of o.g)h[v]++;const n=o.g.length;let a=0,b=255,s=0;
  for(let v=0;v<256;v++){s+=h[v];if(s>n*.02){a=v;break}}s=0;for(let v=255;v>=0;v--){s+=h[v];if(s>n*.02){b=v;break}}
  const k=255/Math.max(8,b-a);return rgba(o,v=>(v-a)*k)}
function limiar(o,frac,C){const{g,W,H}=o,I=new Float64Array((W+1)*(H+1));
  for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=g[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}
  const R=Math.max(6,Math.round(Math.max(W,H)*frac));
  return rgba(o,(v,j)=>{const y=(j/W)|0,x=j-y*W,y0=Math.max(0,y-R),y1=Math.min(H,y+R+1),x0=Math.max(0,x-R),x1=Math.min(W,x+R+1);
    const m=(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((y1-y0)*(x1-x0));return v<m-C?0:255})}
function nitidez(o,R,k){const{g,W,H}=o,I=new Float64Array((W+1)*(H+1));
  for(let y=0;y<H;y++){let r=0;for(let x=0;x<W;x++){r+=g[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+r}}
  const n=new Uint8ClampedArray(g.length);
  for(let y=0;y<H;y++){const y0=Math.max(0,y-R),y1=Math.min(H,y+R+1);for(let x=0;x<W;x++){const x0=Math.max(0,x-R),x1=Math.min(W,x+R+1);
    const m=(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((y1-y0)*(x1-x0));n[y*W+x]=g[y*W+x]+k*(g[y*W+x]-m)}}
  return{d:o.d,g:n,W,H}}
function tenta(p,W,H){const q=jsQR(p,W,H,{inversionAttempts:"dontInvert"});return q&&q.data?q.data:null}
function ler(img){if(typeof jsQR!=="function")return null;
  const passos=[[[0,0,1,1],1200],[[0,.4,1,.6],1200],[[0,0,1,1],800],[[0,.25,1,.5],1000]];
  for(const[r,max] of passos){
    const c=cv(img,max,r),o=gray(c);
    let t=tenta(esticar(o),o.W,o.H);if(t)return t;
    t=tenta(limiar(o,.03,4),o.W,o.H);if(t)return t;
    t=tenta(limiar(o,.08,2),o.W,o.H);if(t)return t;
    const n=nitidez(o,Math.max(2,Math.round(o.W/250)),2.5);t=tenta(esticar(n),o.W,o.H);if(t)return t;
    t=tenta(limiar(n,.03,4),o.W,o.H);if(t)return t}
  return null}
G.QrExtra={ler};
})(window);
