/* Escanear documento — scanner de notas feito no próprio aparelho (sem internet, sem bibliotecas).
   Acha as bordas do papel, deixa ajustar os 4 cantos, endireita a perspectiva e realça o contraste.
   Uso: DocScanner.open(blobDaFoto) -> Promise<Blob JPEG | null (cancelado)> */
(function(){
"use strict";
const MAX_SRC=4096;          // lado maior da foto trabalhada (resolução cheia da câmera do iPhone)
const MAX_OUT_PX=8e6;        // pixels máximos do resultado

/* ---------- utilidades ---------- */
function loadImg(blob){return new Promise((ok,err)=>{const u=URL.createObjectURL(blob),i=new Image();
  i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=e=>{URL.revokeObjectURL(u);err(e)};i.src=u})}
function canvasOf(w,h){const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c}
function fromImage(img){const s=Math.min(1,MAX_SRC/Math.max(img.naturalWidth,img.naturalHeight));
  const c=canvasOf(img.naturalWidth*s,img.naturalHeight*s);c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c}
function rotate90(src){const c=canvasOf(src.height,src.width),x=c.getContext("2d");x.translate(c.width,0);x.rotate(Math.PI/2);x.drawImage(src,0,0);return c}
const toBlob=(c,q)=>new Promise(r=>c.toBlob(r,"image/jpeg",q||0.9));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

/* ---------- 1) achar o papel ---------- */
function boxBlur(g,w,h,r){const t=new Float32Array(w*h),o=new Float32Array(w*h),n=2*r+1;
  for(let y=0;y<h;y++){let s=0;const row=y*w;for(let x=-r;x<=r;x++)s+=g[row+Math.min(w-1,Math.max(0,x))];
    for(let x=0;x<w;x++){t[row+x]=s/n;s+=g[row+Math.min(w-1,x+r+1)]-g[row+Math.max(0,x-r)]}}
  for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=t[Math.min(h-1,Math.max(0,y))*w+x];
    for(let y=0;y<h;y++){o[y*w+x]=s/n;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}
  return o}
function otsu(g){const hist=new Float64Array(256);for(const v of g)hist[Math.max(0,Math.min(255,v|0))]++;
  const tot=g.length;let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let sB=0,wB=0,best=0,th=128;for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=tot-wB;if(!wF)break;
    sB+=i*hist[i];const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;th=i}}
  return th}
function hull(pts){pts.sort((a,b)=>a.x-b.x||a.y-b.y);const cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lo=[],up=[];for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p)}
  up.pop();lo.pop();return lo.concat(up)}
function polyArea(q){let a=0;for(let i=0;i<q.length;i++){const p=q[i],n=q[(i+1)%q.length];a+=p.x*n.y-n.x*p.y}return Math.abs(a)/2}
function bestQuad(h){ // os 4 pontos do contorno que formam o maior quadrilátero
  let pts=h;if(pts.length>44){const step=pts.length/44;pts=Array.from({length:44},(_,i)=>h[Math.floor(i*step)])}
  const n=pts.length;if(n<4)return null;let best=0,q=null;
  for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)for(let c=b+1;c<n;c++)for(let d=c+1;d<n;d++){
    const ar=polyArea([pts[a],pts[b],pts[c],pts[d]]);if(ar>best){best=ar;q=[pts[a],pts[b],pts[c],pts[d]]}}
  return q}
function order(q){ // canto superior esquerdo, superior direito, inferior direito, inferior esquerdo
  const c={x:q.reduce((s,p)=>s+p.x,0)/4,y:q.reduce((s,p)=>s+p.y,0)/4};
  const s=q.slice().sort((a,b)=>Math.atan2(a.y-c.y,a.x-c.x)-Math.atan2(b.y-c.y,b.x-c.x)); // começa no canto de cima-esquerda (ângulo ~ -135°)
  let k=0,m=Infinity;s.forEach((p,i)=>{const v=p.x+p.y;if(v<m){m=v;k=i}});return s.slice(k).concat(s.slice(0,k))}
function detect(src){
  const W=src.width,H=src.height,sc=Math.min(1,360/Math.max(W,H)),w=Math.max(8,Math.round(W*sc)),h=Math.max(8,Math.round(H*sc));
  const c=canvasOf(w,h),x=c.getContext("2d");x.drawImage(src,0,0,w,h);const d=x.getImageData(0,0,w,h).data;
  const g=new Float32Array(w*h);for(let i=0;i<w*h;i++){const r=d[i*4],gg=d[i*4+1],b=d[i*4+2];
    // papel = claro e pouco colorido
    const mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);g[i]=0.299*r+0.587*gg+0.114*b-0.5*(mx-mn)}
  const bl=boxBlur(boxBlur(g,w,h,2),w,h,2),th=otsu(bl);
  const m=new Uint8Array(w*h);for(let i=0;i<w*h;i++)m[i]=bl[i]>th?1:0;
  // maior mancha clara
  const lab=new Int32Array(w*h),st=new Int32Array(w*h);let bestL=0,bestN=0,L=0;
  for(let i=0;i<w*h;i++){if(!m[i]||lab[i])continue;L++;let top=0,n=0;st[top++]=i;lab[i]=L;
    while(top){const p=st[--top];n++;const px=p%w,py=(p-px)/w;
      if(px>0&&m[p-1]&&!lab[p-1]){lab[p-1]=L;st[top++]=p-1}if(px<w-1&&m[p+1]&&!lab[p+1]){lab[p+1]=L;st[top++]=p+1}
      if(py>0&&m[p-w]&&!lab[p-w]){lab[p-w]=L;st[top++]=p-w}if(py<h-1&&m[p+w]&&!lab[p+w]){lab[p+w]=L;st[top++]=p+w}}
    if(n>bestN){bestN=n;bestL=L}}
  if(bestN<w*h*0.06)return null;
  const pts=[];for(let y=0;y<h;y++){let a=-1,b=-1;for(let x0=0;x0<w;x0++)if(lab[y*w+x0]===bestL){if(a<0)a=x0;b=x0}
    if(a>=0){pts.push({x:a,y},{x:b+1,y})}}
  const q=bestQuad(hull(pts));if(!q)return null;
  if(polyArea(q)<w*h*0.06)return null;
  const o=order(q.map(p=>({x:p.x,y:p.y})));if(!plausivel(o))return null; // papel cortado na borda da foto: melhor não recortar
  return order(q.map(p=>({x:Math.min(W,Math.max(0,p.x/sc)),y:Math.min(H,Math.max(0,p.y/sc))})))}
function plausivel(q){ // um papel fotografado: lados opostos parecidos e cantos perto de 90°
  const L=[dist(q[0],q[1]),dist(q[1],q[2]),dist(q[2],q[3]),dist(q[3],q[0])];
  if(Math.min(L[0],L[2])/Math.max(L[0],L[2])<0.6||Math.min(L[1],L[3])/Math.max(L[1],L[3])<0.6)return false;
  for(let i=0;i<4;i++){const a=q[(i+3)%4],b=q[i],c=q[(i+1)%4],v1={x:a.x-b.x,y:a.y-b.y},v2={x:c.x-b.x,y:c.y-b.y};
    const ang=Math.acos(Math.max(-1,Math.min(1,(v1.x*v2.x+v1.y*v2.y)/(Math.hypot(v1.x,v1.y)*Math.hypot(v2.x,v2.y)||1))))*180/Math.PI;if(ang<60||ang>120)return false}
  return true}
/* detecção 2: várias tentativas (manchas claras em vários limiares + retas do contorno)
   e fica a que tem borda forte nos 4 lados. Resolve mesa branca, sombra sobre a nota e mesa com objetos. */
function grayOf(src,S){const W=src.width,H=src.height,sc=Math.min(1,S/Math.max(W,H)),w=Math.max(8,Math.round(W*sc)),h=Math.max(8,Math.round(H*sc));
  const c=canvasOf(w,h),x=c.getContext("2d");x.drawImage(src,0,0,w,h);const d=x.getImageData(0,0,w,h).data,g=new Float32Array(w*h),pap=new Float32Array(w*h);
  for(let i=0;i<w*h;i++){const r=d[i*4],gg=d[i*4+1],b=d[i*4+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);g[i]=0.299*r+0.587*gg+0.114*b;pap[i]=g[i]-0.5*(mx-mn)}
  return{w,h,sc,g:boxBlur(g,w,h,1),pap:boxBlur(boxBlur(pap,w,h,2),w,h,2)}}
function blobQuad(v,w,h,th){const m=new Uint8Array(w*h);for(let i=0;i<w*h;i++)m[i]=v[i]>th?1:0;
  const lab=new Int32Array(w*h),st=new Int32Array(w*h);let L=0;const out=[];
  for(let i=0;i<w*h;i++){if(!m[i]||lab[i])continue;L++;let top=0,n=0,borda=0;st[top++]=i;lab[i]=L;
    while(top){const p=st[--top];n++;const px=p%w,py=(p-px)/w;if(px===0||py===0||px===w-1||py===h-1)borda++;
      if(px>0&&m[p-1]&&!lab[p-1]){lab[p-1]=L;st[top++]=p-1}if(px<w-1&&m[p+1]&&!lab[p+1]){lab[p+1]=L;st[top++]=p+1}
      if(py>0&&m[p-w]&&!lab[p-w]){lab[p-w]=L;st[top++]=p-w}if(py<h-1&&m[p+w]&&!lab[p+w]){lab[p+w]=L;st[top++]=p+w}}
    if(n>w*h*0.04)out.push({L,n})}
  out.sort((a,b)=>b.n-a.n);const res=[];
  for(const o of out.slice(0,3)){const pts=[];for(let y=0;y<h;y++){let a=-1,b=-1;for(let x0=0;x0<w;x0++)if(lab[y*w+x0]===o.L){if(a<0)a=x0;b=x0}if(a>=0)pts.push({x:a,y},{x:b+1,y})}
    const q=bestQuad(hull(pts));if(q)res.push(order(q))}
  return res}
function houghQuads(G,w,h){ // retas fortes (Hough) combinadas em quadriláteros
  const mag=new Float32Array(w*h),ang=new Float32Array(w*h);let mm=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;const gx=G[i+1-w]+2*G[i+1]+G[i+1+w]-G[i-1-w]-2*G[i-1]-G[i-1+w],gy=G[i+w-1]+2*G[i+w]+G[i+w+1]-G[i-w-1]-2*G[i-w]-G[i-w+1];
    mag[i]=Math.hypot(gx,gy);ang[i]=Math.atan2(gy,gx);if(mag[i]>mm)mm=mag[i]}
  const T=Math.max(40,mm*0.12),NT=180,diag=Math.ceil(Math.hypot(w,h)),acc=new Float32Array(NT*(2*diag+1));
  const cs=new Float32Array(NT),sn=new Float32Array(NT);for(let t=0;t<NT;t++){cs[t]=Math.cos(t*Math.PI/NT);sn[t]=Math.sin(t*Math.PI/NT)}
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(mag[i]<T)continue;
    let t0=Math.round(((ang[i]+Math.PI)%Math.PI)/Math.PI*NT)%NT; // só ângulos perto da direção do gradiente
    for(let dt=-4;dt<=4;dt++){const t=(t0+dt+NT)%NT,r=Math.round(x*cs[t]+y*sn[t])+diag;acc[t*(2*diag+1)+r]+=1}}
  const R=2*diag+1,picos=[];
  for(let k=0;k<24;k++){let bi=-1,bv=0;for(let i=0;i<acc.length;i++)if(acc[i]>bv){bv=acc[i];bi=i}if(bi<0||bv<Math.min(w,h)*0.12)break;
    const t=(bi/R)|0,r=bi%R-diag;picos.push({t,r,v:bv});
    for(let dt=-8;dt<=8;dt++)for(let dr=-10;dr<=10;dr++){const tt=t+dt,rr=r+diag+dr;const T2=(tt+NT)%NT,rr2=tt<0||tt>=NT?2*diag-rr:rr;if(rr2>=0&&rr2<R)acc[T2*R+rr2]=0}}
  const inter=(a,b)=>{const d=cs[a.t]*sn[b.t]-sn[a.t]*cs[b.t];if(Math.abs(d)<1e-6)return null;return{x:(a.r*sn[b.t]-b.r*sn[a.t])/d,y:(cs[a.t]*b.r-cs[b.t]*a.r)/d}};
  const adiff=(a,b)=>{const d=Math.abs(a.t-b.t)%NT;return Math.min(d,NT-d)};
  const qs=[],n=picos.length;
  for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){if(adiff(picos[a],picos[b])>30||Math.abs(picos[a].r-picos[b].r)<Math.min(w,h)*0.15)continue;
    for(let c=0;c<n;c++)for(let d=c+1;d<n;d++){if(c===a||c===b||d===a||d===b)continue;const P=picos[c],Q=picos[d];
      if(adiff(P,Q)>30||adiff(picos[a],P)<50||Math.abs(P.r-Q.r)<Math.min(w,h)*0.15)continue;
      const q=[inter(picos[a],P),inter(P,picos[b]),inter(picos[b],Q),inter(Q,picos[a])];
      if(q.some(p=>!p||p.x<-w*0.05||p.y<-h*0.05||p.x>w*1.05||p.y>h*1.05))continue;qs.push(order(q))}}
  return qs}
function quadScore(q,G,w,h){ // borda clara por dentro/escura por fora ao longo dos 4 lados
  const cx=(q[0].x+q[1].x+q[2].x+q[3].x)/4,cy=(q[0].y+q[1].y+q[2].y+q[3].y)/4,at=(x,y)=>G[Math.min(h-1,Math.max(0,Math.round(y)))*w+Math.min(w-1,Math.max(0,Math.round(x)))];
  const D=Math.max(2,Math.round(Math.min(w,h)/120)),sup=[];
  for(let k=0;k<4;k++){const A=q[k],B=q[(k+1)%4],len=Math.hypot(B.x-A.x,B.y-A.y);if(len<8)return 0;
    let nx=-(B.y-A.y)/len,ny=(B.x-A.x)/len;const mx=(A.x+B.x)/2,my=(A.y+B.y)/2;if((cx-mx)*nx+(cy-my)*ny<0){nx=-nx;ny=-ny}
    const naBorda=[A,B].every(p=>p.x<3||p.y<3||p.x>w-4||p.y>h-4);if(naBorda){sup.push(0.6);continue}
    let ok=0,N=0;for(let i=1;i<40;i++){const t=i/40,x=A.x+(B.x-A.x)*t,y=A.y+(B.y-A.y)*t;if(x<1||y<1||x>w-2||y>h-2)continue;N++;
      const dIn=at(x+nx*D,y+ny*D),dOut=at(x-nx*D,y-ny*D);if(dIn-dOut>10)ok++}
    sup.push(N<8?0.6:ok/N)}
  const area=polyArea(q)/(w*h);if(area<0.05||area>0.995)return 0;
  const mn=Math.min(...sup),me=sup.reduce((s,v)=>s+v,0)/4;
  return 0.6*mn+0.4*me+0.35*Math.min(area,0.9)}
function detect2(src){
  const W=src.width,H=src.height,o=grayOf(src,480),{w,h,sc,g,pap}=o;
  const cands=[];const old=detect(src);if(old)cands.push(old.map(p=>({x:p.x*sc,y:p.y*sc})));
  const srt=Float32Array.from(pap).sort();for(const pc of [0.35,0.5,0.62,0.72,0.82,0.9])for(const q of blobQuad(pap,w,h,srt[Math.floor(srt.length*pc)]))cands.push(q);
  for(const q of houghQuads(g,w,h))cands.push(q);
  let best=null,bs=0;for(const q of cands){if(typeof plausivel==="function"&&!plausivel(q))continue;const s=quadScore(q,g,w,h);if(s>bs){bs=s;best=q}}
  if(!best||bs<0.45)return old;
  return best.map(p=>({x:Math.min(W,Math.max(0,p.x/sc)),y:Math.min(H,Math.max(0,p.y/sc))}))}
function defaultQuad(W,H){const i=0.06;return[{x:W*i,y:H*i},{x:W*(1-i),y:H*i},{x:W*(1-i),y:H*(1-i)},{x:W*i,y:H*(1-i)}]}

/* ---------- 2) endireitar ---------- */
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;
  [A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];for(let k=i;k<n;k++)A[r][k]-=f*A[i][k];b[r]-=f*b[i]}}
  const x=new Array(n);for(let i=n-1;i>=0;i--){let s=b[i];for(let k=i+1;k<n;k++)s-=A[i][k]*x[k];x[i]=s/A[i][i]}return x}
function homography(from,to){const A=[],b=[];for(let i=0;i<4;i++){const{x,y}=from[i],{x:u,y:v}=to[i];
  A.push([x,y,1,0,0,0,-u*x,-u*y]);b.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);b.push(v)}return solve(A,b)}
function warp(src,q){
  let ow=Math.max(dist(q[0],q[1]),dist(q[3],q[2])),oh=Math.max(dist(q[0],q[3]),dist(q[1],q[2]));
  const s=Math.min(1,Math.sqrt(MAX_OUT_PX/(ow*oh)));ow=Math.max(20,Math.round(ow*s));oh=Math.max(20,Math.round(oh*s));
  const hm=homography([{x:0,y:0},{x:ow,y:0},{x:ow,y:oh},{x:0,y:oh}],q);
  const sw=src.width,sh=src.height,sd=src.getContext("2d").getImageData(0,0,sw,sh).data;
  const out=canvasOf(ow,oh),ox=out.getContext("2d"),od=ox.createImageData(ow,oh),o=od.data;
  for(let v=0;v<oh;v++){const vy=v+0.5;for(let u=0;u<ow;u++){const ux=u+0.5,z=hm[6]*ux+hm[7]*vy+1;
    let x=(hm[0]*ux+hm[1]*vy+hm[2])/z-0.5,y=(hm[3]*ux+hm[4]*vy+hm[5])/z-0.5;
    x=x<0?0:x>sw-1.001?sw-1.001:x;y=y<0?0:y>sh-1.001?sh-1.001:y;
    const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i00=(y0*sw+x0)*4,i10=i00+4,i01=i00+sw*4,i11=i01+4,j=(v*ow+u)*4;
    for(let k=0;k<3;k++)o[j+k]=(sd[i00+k]*(1-fx)+sd[i10+k]*fx)*(1-fy)+(sd[i01+k]*(1-fx)+sd[i11+k]*fx)*fy;
    o[j+3]=255}}
  ox.putImageData(od,0,0);return out}

/* ---------- 3) realçar (tira sombra, papel branco, texto escuro) ---------- */
function enhance(src,mode){
  const w=src.width,h=src.height,x=src.getContext("2d"),id=x.getImageData(0,0,w,h),d=id.data;
  const B=Math.max(8,Math.round(Math.max(w,h)/90)),bw=Math.ceil(w/B),bh=Math.ceil(h/B),bg=new Float32Array(bw*bh);
  // fundo do papel: o mais claro de cada bloquinho (ignora o texto), depois suavizado
  for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){const v=[];for(let y=by*B;y<Math.min(h,by*B+B);y+=2)for(let xx=bx*B;xx<Math.min(w,bx*B+B);xx+=2){const i=(y*w+xx)*4;v.push(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])}
    v.sort((a,b)=>b-a);bg[by*bw+bx]=v[Math.floor(v.length*0.1)]||255}
  const sm=boxBlur(boxBlur(bg,bw,bh,2),bw,bh,2);
  for(let y=0;y<h;y++){const gy=Math.min(bh-1.001,Math.max(0,(y+0.5)/B-0.5)),y0=gy|0,fy=gy-y0;
    for(let xx=0;xx<w;xx++){const gx=Math.min(bw-1.001,Math.max(0,(xx+0.5)/B-0.5)),x0=gx|0,fx=gx-x0;
      const b=(sm[y0*bw+x0]*(1-fx)+sm[y0*bw+x0+1]*fx)*(1-fy)+(sm[(y0+1)*bw+x0]*(1-fx)+sm[(y0+1)*bw+x0+1]*fx)*fy;
      const k=235/Math.max(40,b),i=(y*w+xx)*4;
      if(mode==="cor"){for(let c=0;c<3;c++){const n=Math.min(1,d[i+c]*k/255);d[i+c]=255*Math.pow(n,1.1)}}
      else{let n=Math.min(1,(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])*k/255);n=Math.max(0,(n-0.04)/0.92);const g=255*Math.pow(Math.min(1,n),1.15);d[i]=d[i+1]=d[i+2]=g}}}
  const out=canvasOf(w,h);out.getContext("2d").putImageData(id,0,0);return out}

/* ---------- tela ---------- */
const CSS=`
.dsc{position:fixed;inset:0;z-index:9999;background:#050607;color:#fff;display:flex;flex-direction:column;font-family:var(--f-body,system-ui,sans-serif);
  padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);touch-action:none;-webkit-user-select:none;user-select:none}
.dsc-top{padding:14px 16px 6px;text-align:center}.dsc-top b{display:block;font-size:1.05rem}.dsc-top span{font-size:.84rem;opacity:.7}
.dsc-stage{flex:1;min-height:0;position:relative;margin:8px 12px}
.dsc-stage canvas,.dsc-stage img{position:absolute;display:block}
.dsc-stage svg{position:absolute;overflow:visible;pointer-events:none}
.dsc-h{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;touch-action:none;cursor:grab;display:grid;place-items:center}
.dsc-h::after{content:"";width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.2);border:3px solid var(--accent,#3dffa0);box-shadow:0 0 0 2px rgba(0,0,0,.5)}
.dsc-loupe{position:absolute;width:110px;height:110px;border-radius:50%;border:3px solid #fff;box-shadow:0 6px 20px rgba(0,0,0,.6);pointer-events:none;top:6px;left:6px;display:none;background:#000}
.dsc-bar{display:flex;gap:8px;padding:10px 12px 14px;flex-wrap:wrap;justify-content:center}
.dsc-bar button{flex:1 1 90px;min-height:50px;border-radius:14px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;font:700 .98rem inherit;font-family:inherit;padding:10px 8px;cursor:pointer}
.dsc-bar button.dsc-go{background:var(--grad,#3dffa0);color:var(--accent-ink,#04120b);border-color:transparent;flex:2 1 140px}
.dsc-seg{display:flex;gap:6px;justify-content:center;padding:0 12px}
.dsc-seg button{min-height:38px;border-radius:999px;padding:6px 14px;border:1px solid rgba(255,255,255,.25);background:none;color:#fff;font:600 .9rem inherit;font-family:inherit}
.dsc-seg button[aria-pressed=true]{background:#fff;color:#000}
.dsc-busy{position:absolute;inset:0;display:grid;place-items:center;font-weight:700;background:rgba(0,0,0,.55)}
`;
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
const nextFrame=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,16)));

async function open(blob){
  if(!document.getElementById("dsc-css")){const s=el("style");s.id="dsc-css";s.textContent=CSS;document.head.append(s)}
  let src=fromImage(await loadImg(blob));
  let quad=detect2(src)||defaultQuad(src.width,src.height);
  const root=el("div","dsc");root.setAttribute("role","dialog");root.setAttribute("aria-modal","true");root.setAttribute("aria-label","Escanear documento");
  const top=el("div","dsc-top"),title=el("b"),hint=el("span");top.append(title,hint);
  const stage=el("div","dsc-stage"),seg=el("div","dsc-seg"),bar=el("div","dsc-bar");
  root.append(top,stage,seg,bar);document.body.append(root);
  const prevOverflow=document.body.style.overflow;document.body.style.overflow="hidden";

  return await new Promise(resolve=>{
    let result=null,mode="doc",warped=null,ro=null;
    const done=v=>{if(ro)ro.disconnect();window.removeEventListener("resize",onResize);document.body.style.overflow=prevOverflow;root.remove();resolve(v)};
    const busy=t=>{const b=el("div","dsc-busy",t);stage.append(b);return b};
    let layout=()=>{};const onResize=()=>layout();

    function stepCorners(){
      title.textContent="Ajuste os cantos da nota";hint.textContent="Arraste as bolinhas até as pontas do papel";
      stage.textContent="";seg.textContent="";bar.textContent="";
      const cv=el("canvas"),svgNS="http://www.w3.org/2000/svg",svg=document.createElementNS(svgNS,"svg"),poly=document.createElementNS(svgNS,"polygon");
      poly.setAttribute("fill","rgba(61,255,160,.12)");poly.setAttribute("stroke","#fff");poly.setAttribute("stroke-width","2");svg.append(poly);
      const loupe=el("canvas","dsc-loupe");loupe.width=loupe.height=220;
      stage.append(cv,svg,loupe);const hs=quad.map(()=>{const h=el("div","dsc-h");h.setAttribute("aria-label","canto");stage.append(h);return h});
      let k=1,ox=0,oy=0;
      layout=()=>{const sw=stage.clientWidth,sh=stage.clientHeight;if(!sw||!sh)return;k=Math.min(sw/src.width,sh/src.height);
        const dw=src.width*k,dh=src.height*k;ox=(sw-dw)/2;oy=(sh-dh)/2;
        const dpr=Math.min(2,window.devicePixelRatio||1);cv.width=Math.round(dw*dpr);cv.height=Math.round(dh*dpr);
        Object.assign(cv.style,{left:ox+"px",top:oy+"px",width:dw+"px",height:dh+"px"});cv.getContext("2d").drawImage(src,0,0,cv.width,cv.height);
        Object.assign(svg.style,{left:"0",top:"0",width:sw+"px",height:sh+"px"});draw()};
      const draw=()=>{poly.setAttribute("points",quad.map(p=>(ox+p.x*k)+","+(oy+p.y*k)).join(" "));
        hs.forEach((h,i)=>{h.style.left=(ox+quad[i].x*k)+"px";h.style.top=(oy+quad[i].y*k)+"px"})};
      const showLoupe=p=>{const lx=loupe.getContext("2d"),z=3,r=110/z/k*1;lx.fillStyle="#000";lx.fillRect(0,0,220,220);
        lx.drawImage(src,p.x-r,p.y-r,2*r,2*r,0,0,220,220);lx.strokeStyle="#3dffa0";lx.lineWidth=2;lx.beginPath();lx.moveTo(110,90);lx.lineTo(110,130);lx.moveTo(90,110);lx.lineTo(130,110);lx.stroke();
        loupe.style.display="block";const sr=stage.getBoundingClientRect(),hx=ox+p.x*k,hy=oy+p.y*k;loupe.style.left=(hx<sr.width/2?sr.width-122:6)+"px";loupe.style.top=(hy<sr.height/2?sr.height-122:6)+"px"};
      hs.forEach((h,i)=>{let id=null,dx=0,dy=0;
        h.addEventListener("pointerdown",e=>{e.preventDefault();id=e.pointerId;h.setPointerCapture(id);const r=stage.getBoundingClientRect();
          dx=(ox+quad[i].x*k)-(e.clientX-r.left);dy=(oy+quad[i].y*k)-(e.clientY-r.top);showLoupe(quad[i])});
        h.addEventListener("pointermove",e=>{if(e.pointerId!==id)return;const r=stage.getBoundingClientRect();
          quad[i]={x:Math.min(src.width,Math.max(0,(e.clientX-r.left+dx-ox)/k)),y:Math.min(src.height,Math.max(0,(e.clientY-r.top+dy-oy)/k))};draw();showLoupe(quad[i])});
        const up=e=>{if(e.pointerId!==id)return;id=null;loupe.style.display="none"};h.addEventListener("pointerup",up);h.addEventListener("pointercancel",up)});
      const bCancel=el("button",null,"Cancelar"),bRot=el("button",null,"Girar ↻"),bAll=el("button",null,"Página toda"),bGo=el("button","dsc-go","Recortar");
      [bCancel,bRot,bAll,bGo].forEach(b=>b.type="button");bar.append(bCancel,bRot,bAll,bGo);
      bCancel.onclick=()=>done(null);
      bAll.onclick=()=>{quad=[{x:0,y:0},{x:src.width,y:0},{x:src.width,y:src.height},{x:0,y:src.height}];draw()};
      bRot.onclick=()=>{const H=src.height;quad=quad.map(p=>({x:H-p.y,y:p.x}));quad=order(quad);src=rotate90(src);layout()};
      bGo.onclick=async()=>{const b=busy("Endireitando…");await nextFrame();
        try{warped=warp(src,order(quad))}catch(e){console.error(e);warped=null}b.remove();if(warped)stepResult()};
      requestAnimationFrame(layout);
    }

    async function stepResult(){
      title.textContent="Confira a nota escaneada";hint.textContent="Escolha o visual que ficou mais legível";
      stage.textContent="";seg.textContent="";bar.textContent="";
      const img=el("img");img.alt="Nota escaneada";stage.append(img);
      const opts=[["doc","Realçado"],["cor","Cor"],["orig","Original"]];
      const bs=opts.map(([m,t])=>{const b=el("button",null,t);b.type="button";b.setAttribute("aria-pressed",String(m===mode));b.onclick=()=>{mode=m;render()};seg.append(b);return b});
      const bBack=el("button",null,"Voltar"),bGo=el("button","dsc-go","Usar esta");[bBack,bGo].forEach(b=>b.type="button");bar.append(bBack,bGo);
      let url=null;
      layout=()=>{const sw=stage.clientWidth,sh=stage.clientHeight;if(!result||!sw)return;const k=Math.min(sw/result.width,sh/result.height);
        const dw=result.width*k,dh=result.height*k;Object.assign(img.style,{left:(sw-dw)/2+"px",top:(sh-dh)/2+"px",width:dw+"px",height:dh+"px"})};
      async function render(){bs.forEach((b,i)=>b.setAttribute("aria-pressed",String(opts[i][0]===mode)));
        const bz=busy("Realçando…");await nextFrame();
        try{result=mode==="orig"?warped:enhance(warped,mode)}catch(e){console.error(e);result=warped}
        const bl=await toBlob(result,0.88);if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(bl);img.src=url;bz.remove();layout()}
      bBack.onclick=()=>{if(url)URL.revokeObjectURL(url);stepCorners()};
      bGo.onclick=async()=>{const bz=busy("Salvando…");await nextFrame();const bl=await toBlob(result,0.9);if(url)URL.revokeObjectURL(url);bz.remove();done(bl)};
      await render();
    }

    window.addEventListener("resize",onResize);
    if(window.ResizeObserver){ro=new ResizeObserver(()=>layout());ro.observe(stage)}
    stepCorners();
  });
}
window.DocScanner={open,_test:{detect:detect2,detect1:detect,warp,enhance,order}};
})();
