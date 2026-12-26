/* Despesas Casa Diretoria: leitura da nota (QR NFC-e, página da SEFAZ, texto da foto) e categorias dos itens. Sem bibliotecas. */
"use strict";
function onlyDigits(s){return String(s||"").replace(/\D/g,"")}
function cnpjValid(c){
  c=onlyDigits(c); if(c.length!==14||/^(\d)\1+$/.test(c)) return false;
  const calc=(len)=>{const w=len===12?[5,4,3,2,9,8,7,6,5,4,3,2]:[6,5,4,3,2,9,8,7,6,5,4,3,2];
    let s=0;for(let i=0;i<len;i++) s+=+c[i]*w[i]; const r=s%11; return r<2?0:11-r};
  return calc(12)===+c[12] && calc(13)===+c[13];
}
function fmtCnpj(c){c=onlyDigits(c);return c.length===14?c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,"$1.$2.$3/$4-$5"):c}
function parseMoney(s){ // "1.234,56" -> 1234.56 ; "45.90" -> 45.9
  s=String(s||"").trim().replace(/[R$\s]/g,""); if(!s) return NaN;
  if(/,\d{1,2}$/.test(s)) s=s.replace(/\./g,"").replace(",",".");
  else s=s.replace(/,/g,"");
  return parseFloat(s);
}
function moneyStr(n){return isFinite(n)?n.toFixed(2).replace(".",","):""}
/* NFC-e QR code: ?p=CHAVE|versao|tpAmb|... (v2/v3) or old ?chNFe=...&dhEmi=hex&vNF= */
function parseNfceQr(text){
  const out={url:null,chave:null};
  if(!text) return null;
  const t=text.trim();
  if(/^https:\/\//i.test(t)) out.url=t;
  let m=t.match(/[?&]p=([^&]+)/i);
  if(m){
    const parts=decodeURIComponent(m[1]).split("|");
    if(/^\d{44}$/.test(parts[0])) out.chave=parts[0];
    // offline emission: CHAVE|ver|tpAmb|dia|valor|...
    if(parts.length>=5 && /^\d{1,2}$/.test(parts[3]) && /^\d+(\.\d{1,2})?$/.test(parts[4])){out.dia=+parts[3];out.valor=parseFloat(parts[4]);}
  } else {
    m=t.match(/chNFe=(\d{44})/i); if(m) out.chave=m[1];
    m=t.match(/vNF=([\d.]+)/i); if(m) out.valor=parseFloat(m[1]);
    m=t.match(/dhEmi=([0-9a-f]+)/i);
    if(m){try{const iso=m[1].match(/../g).map(h=>String.fromCharCode(parseInt(h,16))).join("");const d=iso.match(/^(\d{4})-(\d{2})-(\d{2})/);if(d) out.dataIso=`${d[1]}-${d[2]}-${d[3]}`;}catch(e){}}
  }
  if(!out.chave){const k=onlyDigits(t).match(/\d{44}/);if(k&&/nfc|nfe|sefaz|fazenda/i.test(t)) out.chave=k[0];}
  if(!out.chave) return null;
  const c=out.chave;
  out.uf=c.slice(0,2); out.aa=+c.slice(2,4); out.mm=+c.slice(4,6);
  out.cnpj=c.slice(6,20); out.modelo=c.slice(20,22); out.numero=String(+c.slice(25,34));
  if(out.dia && !out.dataIso){const y=2000+out.aa;out.dataIso=`${y}-${String(out.mm).padStart(2,"0")}-${String(out.dia).padStart(2,"0")}`;}
  return out;
}

/* Trocas comuns da leitura dentro de valores: "38,4]" → "38,41", "18,/5" → "18,75", "3/,90" → "37,90" (datas e CNPJ não são tocados) */
function arrumarValores(t){return String(t||"")
  .replace(/(\d)\/(?=[.,]\d{2}(?!\d))/g,"$17").replace(/(\d[.,])\/(?=\d(?!\d))/g,"$17").replace(/(\d[.,]\d)\/(?![\d\w])/g,"$17")
  .replace(/(\d[.,]\d)[\]|Il!](?![\w,.])/g,"$11").replace(/(\d[.,]\d{2})\](?!\w)/g,"$1")}

function parseReceiptText(raw){
  const r={};
  const lines=arrumarValores(raw).split(/\r?\n/).map(l=>l.replace(/\s+/g," ").trim()).filter(Boolean);
  const all=lines.join("\n");
  // CNPJ: prefer a valid one
  // CNPJ: OCR swaps digits for look-alike letters (O→0, I→1...). Fix those inside number-like runs, then
  // look for 14 digits that pass the check digits; on a "CNPJ" line also try dropping one stray digit.
  const fixDig=t=>t.replace(/[OoDQCU]/g,"0").replace(/[Il|!]/g,"1").replace(/S/g,"5").replace(/B/g,"8").replace(/Z/g,"2");
  const runs=[];for(const l of lines){for(const m of l.matchAll(/[0-9OoDQCUIl|!SBZ][0-9OoDQCUIl|!SBZ .,\/'-]{12,}[0-9OoDQCUIl|!SBZ]/g)){
    if((m[0].match(/\d/g)||[]).length<10) continue; runs.push({d:onlyDigits(fixDig(m[0])),lab:/cnpj|cnp\W/i.test(l)})}}
  let cnpjOk="",cnpjAny="";
  for(const {d,lab} of runs){
    for(let i=0;i+14<=d.length&&!cnpjOk;i++){const w=d.slice(i,i+14);if(cnpjValid(w))cnpjOk=w;}
    if(!cnpjOk&&lab&&d.length===15){for(let i=0;i<15&&!cnpjOk;i++){const w=d.slice(0,i)+d.slice(i+1);if(cnpjValid(w))cnpjOk=w}}
    if(!cnpjOk&&lab&&d.length>=14){ // one misread digit: try the usual "/0001" branch, then look-alike digits; accept only a single answer
      const d0=d;{const d=d0.slice(0,14);
      const alt={"0":"8","8":"03","1":"7","7":"1","3":"8","5":"6","6":"5","9":"0"},found=new Set();
      const br=d.slice(0,8)+"0001"+d.slice(12);if(br!==d&&cnpjValid(br))found.add(br);
      if(!found.size)for(let i=0;i<14;i++)for(const c of alt[d[i]]||""){const w=d.slice(0,i)+c+d.slice(i+1);if(cnpjValid(w))found.add(w)}
      if(found.size===1) cnpjOk=[...found][0];
    }}
    if(!cnpjAny&&lab&&d.length>=14) cnpjAny=d.slice(0,14);
    if(cnpjOk) break;
  }
  if(cnpjOk||cnpjAny) r.cnpj=fmtCnpj(cnpjOk||cnpjAny);
  // Date: first dd/mm/yyyy, prefer one on an "emissão" line
  // Only dates from the last 13 months (and not in the future) count: OCR turns 2026 into 2008, 2028, 7008...
  const dRe=/(?<!\d)(\d{2})[\/.-](\d{2})[\/.-](\d{4}|\d{2})(?!\d)/g;
  const hoje=new Date();
  const iso=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  const plaus=(y,m,d)=>{const t=new Date(y,m-1,d);if(t.getMonth()!==m-1||t.getDate()!==d) return false;const dias=(hoje-t)/864e5;return dias>-1&&dias<400};
  const cands=[];
  lines.forEach((l,i)=>{for(const m of l.matchAll(dRe)){const d=+m[1],mo=+m[2],y=m[3].length===2?2000+(+m[3]):+m[3];
    cands.push({d,mo,y,i,l,em:/emiss|data|dt\.?\s|\d{1,2}:\d{2}/i.test(l),ok:plaus(y,mo,d)})}});
  const best=cands.find(c=>c.ok&&c.em)||cands.find(c=>c.ok);
  if(best){r.data=iso(best.y,best.mo,best.d);r._dataLinha=best.l}
  else{ // day and year readable, month garbled ("27/25/2026"): take the latest month that is not in the future
    const c=cands.find(c=>c.d>=1&&c.d<=31&&c.y===hoje.getFullYear()&&(c.mo<1||c.mo>12));
    if(c){let m=hoje.getMonth()+1;if(c.d>hoje.getDate())m--;if(m>=1&&plaus(c.y,m,c.d)){r.data=iso(c.y,m,c.d);r._dataLinha=c.l;r._dataIncerta=true}}
  }
  // Time of the purchase (for Lanche / Almoço / Jantar): next to the date, else on an "emissão"/"data" line
  const hRe=/(?<!\d)([01]?\d|2[0-3])\s?[:hH]\s?([0-5][0-9OoÓó])(?:[:.]\d{2})?(?!\d)/;
  const hl=[r._dataLinha,...lines.filter(l=>/emiss|data|hora/i.test(l))].find(l=>l&&hRe.test(l));
  if(hl){const m=hl.match(hRe);r.hora=`${m[1].padStart(2,"0")}:${m[2].replace(/[OoÓó]/g,"0")}`}
  delete r._dataLinha;
  // Total
  const mRe=/(\d{1,3}(?:[.\s]\d{3})*,\s?\d{2})(?!\d)/g;
  const mReTot=/(\d{1,3}(?:[.\s]\d{3})*[,.]\s?\d{2})(?!\d)/g; // on total lines OCR often reads the comma as a dot
  const lastMoney=l=>{const ms=[...l.matchAll(mReTot)];return ms.length?parseMoney(ms[ms.length-1][1].replace(/\s/g,"")):NaN};
  const prio=[/valor\s*a\s*pagar/i,/valor\s*total/i,/(?<!sub\s*)total\s*(geral|a\s*pagar|r\$)/i,/^total\b/i,/(?<!sub\s*)\btotal\b/i,/sub\s*total/i];
  for(const re of prio){
    for(let i=0;i<lines.length;i++){
      const l=lines[i]; if(!re.test(l)||/itens|qtd|qtde|tribut|desconto|acr[eé]sc/i.test(l)) continue;
      let v=lastMoney(l); if(!isFinite(v)&&lines[i+1]) v=lastMoney(lines[i+1]);
      if(isFinite(v)&&v>0){r.valor=v;r.valorFonte="linha";break}
    }
    if(r.valor) break;
  }
  // O que foi pago menos o troco também dá o total
  {const pg=lines.filter(l=>/^\W*(dinheiro|cart[aã]o|pix\b|d[eé]bito|cr[eé]dito|valor\s*(pago|recebido))/i.test(l)).map(lastMoney).filter(v=>v>0);
    const tl=lines.find(l=>/^\W*troco\b/i.test(l)),tr=tl?lastMoney(tl):0;
    if(pg.length===1&&isFinite(tr)&&pg[0]>tr)r.pago=Math.round((pg[0]-tr)*100)/100}
  if(!r.valor){const vs=[...all.matchAll(mRe)].map(m=>parseMoney(m[1].replace(/\s/g,""))).filter(v=>v>0&&v<100000);if(vs.length){r.valor=Math.max(...vs);r.valorFonte="maior"}}
  // Currency: only when the receipt clearly says so (Brazilian receipts stay BRL)
  const mo=detectarMoeda(all); if(mo) r.moeda=mo;
  // Payment
  const low=all.toLowerCase();
  if(/vale.?refei|vale.?alimenta|\bvr\b|ticket|alelo|sodexo|pluxee|\bvb\b|\bflash\b|\bcaju\b/.test(low)) r.pagamento="Vale-refeição";
  else if(/d[eé]bito/.test(low)) r.pagamento="Cartão de débito";
  else if(/cr[eé]dito/.test(low)) r.pagamento="Cartão de crédito";
  else if(/\bpix\b/.test(low)) r.pagamento="PIX";
  else if(/dinheiro/.test(low)) r.pagamento="Dinheiro";
  // Establishment: first meaningful line before the CNPJ line
  const letras=t=>(String(t).match(/[A-Za-zÀ-ú]/g)||[]).length;
  const limpa=limparNome;
  const skip=/danfe|documento|auxiliar|nota fiscal|consumidor|cnpj|^ie\b|inscri|cupom|extrato|sat\b|www|http|via (do )?(cliente|estab)|^rua\b|^av\b|avenida|rodovia/i;
  let est="";
  // Name on the same line as the CNPJ: "CNPJ: 40.799.910/0001-09 BAR E RESTAURANTE..." or "SAO BARTOLOMEU CNPJ: 28.796..."
  const cLine=lines.findIndex(l=>/cnpj|cnp\W/i.test(l)&&/\d{3}/.test(l));
  if(cLine>=0){const l=lines[cLine];
    const mm=l.match(/\d[\d.\s\/\\,-]{12,}\d/);const depois=mm?l.slice(mm.index+mm[0].length):"";const antes=l.split(/cnp[j\W]/i)[0];
    if(letras(depois)>=5&&/[A-Za-zÀ-ú]{3}/.test(depois)){est=limpa(depois);const nx=lines[cLine+1]||"";if(/^\S+\s+(LTDA|L[I1]DA|ME|EIRELI|S\/?A)\b/i.test(nx)||/^(LTDA|ME|EIRELI)\b/i.test(nx))est+=" "+limpa(nx)}
    else if(letras(antes)>=5) est=limpa(antes);}
  if(!est){const cIdx=lines.findIndex(l=>/cnpj/i.test(l)||/\d{14}/.test(onlyDigits(l)));
    const pool=(cIdx>0?lines.slice(0,cIdx):lines.slice(0,4));
    const e=pool.find(l=>letras(l)>=5&&!skip.test(l)&&letras(l)>=l.replace(/\s/g,"").length*0.6);
    if(e) est=limpa(e);}
  if(est) r.estabelecimento=est;
  return r;
}
/* Establishment name: remove OCR debris and fix common misreadings ("Spertercado" → "Supermercado", "L1DA" → "LTDA") */
const PALAVRAS=("SUPERMERCADO SUPERMERCADOS MERCADO MERCADAO MERCEARIA RESTAURANTE RESTAURANTES LANCHONETE LANCHES PADARIA PANIFICADORA PANIFICACAO "+
  "CONFEITARIA CHURRASCARIA CHURRASCO PIZZARIA CANTINA COMERCIO COMERCIAL ALIMENTOS ALIMENTACAO REFEICOES CAFETERIA HOTEL POUSADA POSTO "+
  "DROGARIA FARMACIA DISTRIBUIDORA BEBIDAS EMPORIO PALACIO QUEIJO QUEIJOS SABOR SABORES COZINHA GRILL BURGER HAMBURGUERIA PASTELARIA "+
  "SORVETERIA ACOUGUE HORTIFRUTI ATACADO ATACADISTA VAREJO VAREJISTA SERVICOS EMPREENDIMENTOS PARTICIPACOES EIRELI BRASIL MINAS GERAIS "+
  "SANTOS SANTA SANTO CASA DOCES CARNES PEIXES FRUTOS SUSHI CULINARIA GASTRONOMIA BISTRO BUFFET SERVICE EXPRESS CENTRO FOODS INDUSTRIA "+
  "SALGADOS NATURAL ESPETINHO ESPETARIA TEMAKERIA GALETERIA CHOPERIA CERVEJARIA PETISCARIA BOTECO ARMAZEM QUITANDA DELICATESSEN LOJAS "+
  "RESTAURANT COFFEE CAFE BAR LTDA").split(" ");
function semAcento(t){return String(t).normalize("NFD").replace(/[\u0300-\u036f]/g,"")}
function lev(a,b){const m=a.length,n=b.length;if(Math.abs(m-n)>2)return 9;let p=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function corrigirPalavra(w){
  const u=semAcento(w).toUpperCase();if(u.length<6||!/^[A-Z]+$/.test(u)||PALAVRAS.includes(u)) return w;
  const lim=u.length>=9?2:1;let best=null,bd=9,empate=false;
  for(const p of PALAVRAS){const d=lev(u,p);if(d<bd){bd=d;best=p;empate=false}else if(d===bd)empate=true}
  if(!best||bd>lim||empate) return w;
  return w===w.toUpperCase()?best:best[0]+best.slice(1).toLowerCase();
}
function limparNome(t){
  let s=String(t||"").replace(/[|"“”'`´^~_*=<>«»\\{}\[\]—–]+/g," ").replace(/\s+/g," ").trim();
  let w=s.split(" ").filter(x=>/[A-Za-zÀ-ú0-9&]/.test(x));
  // letters misread as digits inside words: PAL4CIO → PALACIO
  w=w.map(x=>{const l=(x.match(/[A-Za-zÀ-ú]/g)||[]).length,d=(x.match(/[0-9]/g)||[]).length;
    return l>=3&&d&&d<=2&&l/(l+d)>=.7?x.replace(/0/g,"O").replace(/1/g,"I").replace(/5/g,"S").replace(/8/g,"B").replace(/4/g,"A"):x});
  while(w.length>1&&(/^[a-zà-ú]$/.test(w[0])||/^[^A-Za-zÀ-ú]+$/.test(w[0])&&!/^\d{2,}$/.test(w[0]))) w.shift(); // "o PALACIO" → "PALACIO"
  while(w.length>1&&(/^[a-zà-ú]$/.test(w[w.length-1])||/^[^A-Za-zÀ-ú0-9]+$/.test(w[w.length-1]))) w.pop();
  // company suffix read wrong: Lida, L1DA, LTOA, Lima → LTDA
  if(w.length>=2){const z=w[w.length-1];if(/^l[a-z0-9|]{2}a\.?$/i.test(z)&&!/^ltda$/i.test(z)&&lev(semAcento(z).toUpperCase().replace(/[^A-Z0-9]/g,""),"LTDA")<=2){const resto=w.slice(0,-1).join("");w[w.length-1]=resto===resto.toUpperCase()?"LTDA":"Ltda"}}
  w=w.map(corrigirPalavra);
  return w.join(" ").replace(/^[^A-Za-zÀ-ú0-9]+|[^A-Za-zÀ-ú0-9.)]+$/g,"").trim();
}
/* Lanche / Almoço / Jantar from the time on the receipt */
function detectarMoeda(){return ""}

/* ---------- Números ---------- */
// Quantidade: "5,000" "5.0000" "1,5" "10" → número (ponto ou vírgula como decimal; "1.234,5" padrão BR)
function parseQtd(s){s=String(s||"").trim().replace(/\s/g,"");if(!s)return NaN;
  if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");else s=s.replace(",",".");return parseFloat(s)}
// Valor em R$: "1.229,16" "349,5" "349.50" "22.99"
function parseValor(s){s=String(s||"").trim().replace(/[R$\s]/g,"");if(!s)return NaN;
  if(s.includes(",")){s=s.replace(/\./g,"").replace(",",".");return parseFloat(s)}
  if(/\.\d{3}$/.test(s)&&!/\.\d{1,2}$/.test(s))return parseFloat(s.replace(/\./g,"")); // 1.229 → 1229
  return parseFloat(s)}
const r2=n=>Math.round((+n||0)*100)/100;
const UNIDADES={UN:"un",UM:"un",TM:"un",UNO:"un",UND:"un",UNID:"un",UNI:"un",U:"un",KG:"kg",K6:"kg",KGS:"kg",G:"g",GR:"g",L:"L",LT:"L",LTS:"L",ML:"ml",PC:"pç",PCT:"pct",PT:"pct",CX:"cx",FD:"fd",DZ:"dz",BD:"bd",GF:"gf",SC:"sc",M:"m",M2:"m²",PAR:"par",KIT:"kit",FR:"fr",LATA:"lata",BJ:"bj",TB:"tb",RL:"rl",VD:"vd",PO:"pote",POT:"pote",BAN:"bdj",BDJ:"bdj",CJ:"cj",SAC:"sc"};
function unidade(u){u=String(u||"").toUpperCase().replace(/[^A-Z0-9]/g,"");return UNIDADES[u]||(u?u.toLowerCase():"un")}

/* ---------- Itens pela página oficial da SEFAZ (consulta pelo QR) ----------
   Funciona com os dois layouts usados nos portais NFC-e (o "padrão nacional" com #tabResult/.txtTit/.Rqtd
   e o do Portal SPED de MG, com "Qtde total de ítens / UN / Valor total R$"). Recebe um Document (DOMParser). */
function txt(el){return el?String(el.textContent||"").replace(/\s+/g," ").trim():""}
function parseSefazDoc(doc){
  const r={itens:[],origem:"SEFAZ"};
  const rows=[...doc.querySelectorAll("tr")];
  const itemRows=rows.filter(tr=>/C[óo]d(igo)?\.?\s*:?\s*[0-9A-Za-z]/.test(txt(tr))&&/(Qtde|Qtd)/i.test(txt(tr))&&!tr.querySelector("tr"));
  for(const tr of itemRows){
    const t=txt(tr);
    let desc=txt(tr.querySelector(".txtTit,.txtTit2,h7,.fixo-prod-serv-descricao"));
    if(!desc){desc=t.split(/\(?\s*C[óo]d(igo)?\.?\s*:/i)[0].trim()}
    const cod=(t.match(/C[óo]d(?:igo)?\.?\s*:?\s*([0-9A-Za-z.\-\/]+)/i)||[])[1]||"";
    const q=(t.match(/Qtde?\.?(?:\s*total\s*de\s*[íi]tens)?\s*:?\s*([\d.,]+)/i)||[])[1];
    const un=(t.match(/\bUN\s*:\s*([A-Za-z0-9]+)/)||[])[1]||"";
    const vu=(t.match(/Vl\.?\s*Unit\.?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i)||[])[1];
    let vt=(t.match(/Vl\.?\s*Total\s*:?\s*(?:R\$\s*)?([\d.,]+)/i)||t.match(/Valor\s*total\s*R?\$?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i)||[])[1];
    if(!vt){const v=txt(tr.querySelector(".valor"));if(v)vt=v}
    if(!vt){const ms=[...t.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)/g)];if(ms.length)vt=ms[ms.length-1][1]}
    const qtd=parseQtd(q),total=parseValor(vt);
    let vunit=parseValor(vu);if(!isFinite(vunit)&&isFinite(qtd)&&qtd>0&&isFinite(total))vunit=Math.round(total/qtd*1000)/1000;
    if(!desc||!isFinite(total))continue;
    r.itens.push({desc:desc.replace(/\s*\(\s*$/,""),cod,qtd:isFinite(qtd)?qtd:1,un:unidade(un),vunit:isFinite(vunit)?vunit:total,total:r2(total)});
  }
  // Cabeçalho e totais: texto da página sem as linhas de item
  const clone=doc.body?doc.body.cloneNode(true):doc.documentElement.cloneNode(true);
  for(const tr of [...clone.querySelectorAll("tr")])if(/C[óo]d(igo)?\.?\s*:?\s*[0-9A-Za-z]/.test(txt(tr))&&/(Qtde|Qtd)/i.test(txt(tr))&&!tr.querySelector("tr"))tr.remove();
  const resto=txt(clone);
  r.nome=txt(doc.querySelector(".txtTopo,#u20"))||txt(doc.querySelector("thead h4, th h4, h4 b, h4"))||"";
  if(!r.nome){const m=resto.match(/^(.{3,80}?)\s*CNPJ/i);if(m)r.nome=m[1].trim()}
  const cn=resto.match(/CNPJ\s*:?\s*(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})/i);if(cn)r.cnpj=fmtCnpj(cn[1]);
  const em=resto.match(/Emiss[ãa]o\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s*(\d{2}:\d{2})?/i)||resto.match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}:\d{2}):\d{2}/);
  if(em){r.dataIso=`${em[3]}-${em[2]}-${em[1]}`;if(em[4])r.hora=em[4]}
  const tot=resto.match(/Valor\s*a\s*pagar\s*R?\$?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i)||resto.match(/Valor\s*total\s*R?\$?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i)||resto.match(/Valor\s*total\s*(?:da\s*nota)?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i);
  if(tot)r.total=r2(parseValor(tot[1]));
  const de=resto.match(/Descontos?\s*R?\$?\s*:?\s*(?:R\$\s*)?([\d.,]+)/i);r.desconto=de?r2(parseValor(de[1])):0;
  const nu=resto.match(/N[úu]mero\s*:?\s*(\d{1,9})/i);if(nu)r.numero=String(+nu[1]);
  const se=resto.match(/S[ée]rie\s*:?\s*(\d{1,3})/i);if(se)r.serie=String(+se[1]);
  const pg=resto.match(/Forma\s*de\s*pagamento\s*:?\s*(?:Valor\s*pago\s*R\$:?)?\s*([A-Za-zÀ-ú ]{4,30}?)\s*[\d]/i);if(pg)r.pagamento=pg[1].trim();
  r.soma=r2(r.itens.reduce((s,i)=>s+i.total,0));
  if(!r.total&&r.itens.length)r.total=r2(r.soma-r.desconto);
  r.ok=r.itens.length>0&&Math.abs(r.soma-r.desconto-r.total)<0.011;
  return r;
}

/* ---------- Itens pelo texto da foto (OCR) ----------
   Linhas típicas: "001 7891234 PICANHA BOV  5,000 KG X 69,90 = 349,50"  ou descrição numa linha e "5,000 KG X 69,90 349,50" na seguinte. */
const fixNum=t=>String(t).replace(/[Oo]/g,"0").replace(/[Il|tíià]/g,"1").replace(/S/g,"5").replace(/B/g,"8");
// qtd  unidade  [x]  unitário  [=]  total   (OCR troca o "x" por E, À, Y, %; o "1" por |, t, à)
const ITEM_RE=/(?:^|\s)([0-9OoIl|tíià]{1,4}(?:[.,][0-9OoIl|]{1,4})?)\s*([A-Za-z]{1,4}6?)\.?\s*(?:[xX×*EÀAYK%][xXY]?\s*)?([0-9OoIl|]{1,6}[.,][0-9OoIl|]{2,3})\s*[=:\-—]?\s*(?:R\$\s*)?([0-9OoIl|]{1,3}(?:[.\s][0-9]{3})*[.,]\s?[0-9OoIl|]{1,2})\s*(?:[A-Z]{0,2}\d{0,2}\*?)?\s*\|?\s*$/;
const pareceCodigo=w=>(w.length>=8&&((w.match(/[0-9OoCDQUIl|$?\/"':.,SsBZ]/g)||[]).length/w.length)>=0.55)||(/^[A-Z0-9\/.\-?$]+$/i.test(w)&&(w.match(/\d/g)||[]).length>=3&&!/(ML|KG|G|L|LT|UN|CM|MM)$/i.test(w));
function limparDesc(s){s=String(s||"").trim().replace(/^\d{1,3}\s+/,"");for(let k=0;k<2;k++){const ws=s.split(" ");if(ws.length>=2&&pareceCodigo(ws[0]))s=ws.slice(1).join(" ")}return String(s||"").replace(/^\s*\d{1,3}\s+/,"").replace(/^\s*[0-9OoIl|]{4,14}\s+/,"").replace(/^\s*\d{1,3}\s+/,"").replace(/[|_~^`´"“”«»{}\[\]<>]+/g," ").replace(/\s+/g," ").trim()}
// "ITEM CANCELADO: 001 VALOR: 18,75" / "CANCELAMENTO DO ITEM 001": o item saiu da compra
const CANC_RE=/[il1|t]t?em\w*.{0,4}cancel|cancel\w*.{0,6}[il1|t]?tem\b/i;
const seqItem=l=>{const m=String(l||"").match(/^\W{0,3}([0-9Oo]{3})\s/);return m?+m[1].replace(/o/gi,"0"):0};
function difUmDigito(a,b){a=a.toFixed(2);b=b.toFixed(2);if(a===b)return false;if(a.length===b.length)return [...a].filter((c,i)=>c!==b[i]).length===1;
  if(a.length!==b.length+1)return false;for(let i=0;i<a.length;i++)if(a.slice(0,i)+a.slice(i+1)===b)return true;return false}
function parseItensTexto(raw){
  let cancelados=0;
  const lines=arrumarValores(raw).split(/\r?\n/).map(l=>l.replace(/\s+/g," ").trim()).filter(Boolean);
  const itens=[];let desconto=0;
  for(let i=0;i<lines.length;i++){
    const l=lines[i];
    if(itens.length&&/qtd\.?\s*total|total\s*bruto|valor\s*(total|a\s*pagar)|^total\b|forma\s*(de\s*)?pag/i.test(l))break;
    if(CANC_RE.test(l)){
      const c=l.match(/(?:cancel\w*|tem)\W+([0-9Oo]{1,3})(?![\w,.])/i),n=c?+c[1].replace(/o/gi,"0"):0,vs=l.match(/\d{1,6}[.,]\d{2}(?!\d)/g),v=vs?parseValor(vs[vs.length-1]):NaN;
      let k=n?itens.findIndex(x=>x.seq===n):-1;
      // sem o número legível: é o item logo acima, se o valor não desmentir
      if(k<0&&itens.length){const u=itens.length-1;if(!(n&&itens[u].seq)&&(isFinite(v)?Math.abs(itens[u].total-v)<0.011:itens[u].linha===i-1))k=u}
      if(k>=0)itens.splice(k,1);cancelados++;continue}
    const m=l.match(ITEM_RE);if(!m)continue;
    let seq=seqItem(l);
    let desc=limparDesc(l.slice(0,m.index));
    if((desc.match(/[A-Za-zÀ-ú]/g)||[]).length<3&&i>0&&!ITEM_RE.test(lines[i-1])){desc=limparDesc(lines[i-1]+" "+desc);seq=seqItem(lines[i-1])}
    const qtd=parseQtd(fixNum(m[1])),vunit=parseValor(fixNum(m[3]));let total=parseValor(fixNum(m[4]).replace(/\s/g,""));
    if(/[.,]\d$/.test(m[4].trim())&&isFinite(qtd*vunit))total=Math.round(qtd*vunit*100)/100;
    if(!isFinite(total)||!isFinite(qtd))continue;
    // item pesado (0,114 kg × 76,90): se só um algarismo do total difere da conta, foi leitura errada desse algarismo
    if(/[.,]\d{3}$/.test(fixNum(m[1]))&&qtd%1&&difUmDigito(total,r2(qtd*vunit)))total=r2(qtd*vunit);
    const conf=Math.abs(qtd*vunit-total)<=Math.max(0.021,total*0.005);
    itens.push({seq,linha:i,desc:desc||"(sem descrição)",cod:"",qtd,un:unidade(m[2]),vunit:isFinite(vunit)?vunit:r2(total/qtd),total:r2(total),conferir:!conf||(desc.match(/[A-Za-zÀ-ú]/g)||[]).length<3});
  }
  for(const l of lines){const d=l.match(/desconto[s]?\b.*?(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/i);if(d&&!ITEM_RE.test(l)){desconto=r2(parseValor(d[1]));break}}
  const qt=String(raw||"").match(/(?:[a-z]{0,2}t[dl]e?|quantidade)\.?\s*total\s*(?:de\s*)?[ií1l]te[nm]s\s*:?\s*([0-9oO]{1,3})(?![0-9]|[.,]\d)/i);
  for(const x of itens)delete x.linha;
  return {itens,desconto,cancelados,soma:r2(itens.reduce((s,i)=>s+i.total,0)),esperados:qt?+qt[1].replace(/o/gi,"0"):0,origem:"Foto (leitura)"};
}
/* Conserta itens com o total mal lido (ex.: "224,99" no lugar de "22,99") quando qtd × unitário fecha a soma da nota.
   "deduzir" (só com o total do QR): calcula o único item ilegível pela diferença. Sem o QR isso inventaria valor. */
function repararItens(it,total,deduzir){
  if(!it||!it.itens.length||!(total>0))return it;
  const alvo=r2(total+(it.desconto||0)),soma=()=>r2(it.itens.reduce((s,i)=>s+i.total,0));
  if(Math.abs(soma()-alvo)<0.011)return it;
  const cand=it.itens.map((x,k)=>({k,calc:r2(x.qtd*x.vunit)})).filter(c=>c.calc>0&&Math.abs(c.calc-it.itens[c.k].total)>0.011);
  const tenta=sel=>{const s=r2(it.itens.reduce((a,x,k)=>a+(sel.has(k)?cand.find(c=>c.k===k).calc:x.total),0));return Math.abs(s-alvo)<0.011};
  let ok=null;for(const c of cand)if(tenta(new Set([c.k]))){ok=new Set([c.k]);break}
  if(!ok&&cand.length>1&&cand.length<=6&&tenta(new Set(cand.map(c=>c.k))))ok=new Set(cand.map(c=>c.k));
  if(!ok&&deduzir){const bad=it.itens.map((x,k)=>k).filter(k=>Math.abs(r2(it.itens[k].qtd*it.itens[k].vunit)-it.itens[k].total)>0.011);
    if(bad.length===1){const k=bad[0],resto=r2(it.itens.reduce((a,x,j)=>a+(j===k?0:x.total),0)),v=r2(alvo-resto);
      if(v>0){const x=it.itens[k];x.total=v;if(x.qtd>0)x.vunit=Math.round(v/x.qtd*100)/100;x.corrigido=true;x.conferir=true;it.soma=soma();return it}}}
  if(ok){for(const k of ok){const c=cand.find(x=>x.k===k);it.itens[k].total=c.calc;it.itens[k].corrigido=true;it.itens[k].conferir=false}it.soma=soma()}
  return it;
}

/* ---------- Categoria de cada item (pela descrição; abreviações de cupom) ---------- */
const CATEGORIAS_ITEM=["Carnes e peixes","Frios e laticínios","Hortifruti","Padaria","Bebidas alcoólicas","Bebidas","Mercearia","Limpeza","Higiene e beleza","Casa e utilidades","Gás","Farmácia","Outros"];
const CAT_ITEM=[
  ["Bebidas alcoólicas",/\b(vinho|vh|vnh|vin|tinto|branco seco|rose|ros[eé]|espumante|esp\b|champ|prosecco|cerv|cerveja|chopp|chope|whisky|whisk|wisky|uisque|vodka|vodca|gin\b|rum\b|cacha[cç]a|pinga|tequila|licor|conhaque|aperol|campari|martini|heineken|stella|brahma|skol|budweiser|corona|amstel|original\b|spaten|eisenbahn|johnnie|jack daniel|chivas|absolut|smirnoff|tanqueray|casillero|concha y toro|salton|miolo|malbec|cabernet|merlot|carmenere|chardonnay|sauvignon|pinot|syrah|tannat)\b/],
  ["Bebidas",/\b(agua|água|ag min|ag\.? ?min|refri|refrig|rfg|coca|guarana|guaraná|fanta|sprite|pepsi|suco|sc\b|del valle|nectar|néctar|cha\b|chá|mate|isot|gatorade|energ|red ?bull|monster|tonica|tônica|h2oh|schweppes|kombucha|agua de coco|água de coco)\b/],
  ["Carnes e peixes",/\b(carne|picanha|picanh|alcatra|maminha|fraldinha|contra ?fil[eé]|ctra|cfile|file mignon|fil[eé]|patinho|acem|ac[eé]m|musculo|m[uú]sculo|costela|cupim|lagarto|cox[aã]o|bisteca|lombo|pernil|su[ií]no|bovin|bov\b|frango|fgo|frg|peito|coxa|sobrecoxa|asa\b|lingui[cç]a|ling\b|lingu|toscana|calabresa|bacon|hamburg|almondega|peixe|til[aá]pia|salm[aã]o|bacalhau|camar[aã]o|atum|sardinha|merluza|pescada|polvo|lula|cordeiro|carre|carr[eé]|kafta|moida|mo[ií]da|chorizo|ancho|prime rib|t-?bone|tomahawk|steak)\b/],
  ["Frios e laticínios",/\b(queijo|qjo|qj\b|mussarela|muss|mu[cç]arela|parmes|provolone|gorgonzola|brie|camembert|requeij|requeijao|ricota|cottage|presunto|pres\b|peito de peru|salame|mortadela|copa\b|leite|lte\b|iogurte|iog\b|manteiga|mant\b|margarina|creme de leite|cr leite|nata\b|coalhada|kefir|ovos?|ovo\b|danone|danoninho|petit)\b/],
  ["Hortifruti",/\b(banana|ban\b|ma[cç][aã]|maca\b|laranja|lim[aã]o|mam[aã]o|manga|uva|melancia|mel[aã]o|abacaxi|morango|kiwi|abacate|pera\b|p[eê]ssego|ameixa|goiaba|maracuj|tomate|tom\b|cebola|ceb\b|alho|batata|bat\b|cenoura|cen\b|alface|r[uú]cula|agri[aã]o|couve|repolho|br[oó]colis|chuchu|abobrinha|ab[oó]bora|berinjela|piment[aã]o|pepino|beterraba|mandioca|aipim|inhame|quiabo|vagem|milho verde|cheiro verde|salsa|cebolinha|coentro|hortel[aã]|manjeric[aã]o|gengibre|cogumelo|champignon|hortifruti|fruta|verdura|legume)\b/],
  ["Padaria",/\b(p[aã]o|pao\b|paes|p[aã]es|bisnaga|baguete|broa|bolo|rosca|croissant|sonho|torrada|biscoito de polvilho|p[aã]o de queijo|pdq|padaria|frances|franc[eê]s)\b/],
  ["Limpeza",/\b(detergente|deterg|det\b|sab[aã]o|sabao|lava ?roupa|amaciante|amac|alvejante|agua sanit|[aá]gua sanit|cloro|desinfet|desinf|multiuso|limpador|veja\b|ypê|ype\b|omo\b|comfort|esponja|bombril|palha de a[cç]o|saco de lixo|saco lixo|lixo\b|pano\b|flanela|vassoura|rodo\b|inseticida|baygon|lustra|cera\b|tira ?manchas|vanish|lysoform|pinho sol)\b/],
  ["Higiene e beleza",/\b(papel higi|pap hig|p\.? ?hig|shampoo|shamp|condicionador|cond\b|sabonete|sabon|creme dental|cr dent|pasta de dente|escova dental|esc dent|fio dental|desodorante|desod|absorvente|fralda|len[cç]o|cotonete|algod[aã]o|barbear|gilete|prestobarba|hidratante|protetor solar|perfume|col[oô]nia|maquiagem|esmalte|acetona|cosm[eé]tic)\b/],
  ["Farmácia",/\b(rem[eé]dio|dipirona|paracetamol|ibuprofeno|dorflex|neosaldina|vitamina|curativo|band-?aid|term[oô]metro|soro fisiol|antisseptico|antiss[eé]ptico|[aá]lcool 70|alcool gel|[aá]lcool gel|farm[aá]cia|drogaria|comprimido|cps\b|cpr\b|mg\b)\b/],
  ["Gás",/\b(g[aá]s|botij[aã]o|glp|p13|p-13)\b/],
  ["Casa e utilidades",/\b(l[aâ]mpada|lampada|pilha|bateria|vela\b|f[oó]sforo|isqueiro|papel alum|alum[ií]nio|papel filme|filme pvc|guardanapo|guard\b|papel toalha|pap toalha|copo desc|prato desc|talher|panela|frigideira|tigela|travessa|ta[cç]a|copo\b|x[ií]cara|toalha|len[cç]ol|travesseiro|cobertor|tapete|extens[aã]o|tomada|fio\b|ventilador|eletro|utilidade|vasilha|pote\b|organizador|cabide|carv[aã]o|acendedor)\b/],
  ["Mercearia",/\b(arroz|feij[aã]o|feijao|a[cç][uú]car|acucar|caf[eé]|cafe\b|farinha|fub[aá]|macarr[aã]o|mac\b|espaguete|massa|molho|extrato|azeite|oleo|[oó]leo|vinagre|sal\b|tempero|maionese|ketchup|mostarda|biscoito|bisc\b|bolacha|chocolate|choc\b|bombom|achocolat|nescau|toddy|cereal|aveia|granola|leite condensado|cr\.? de leite|gelatina|pudim|fermento|amido|maizena|milho|ervilha|azeitona|palmito|atum em|sardinha em|conserva|enlatado|pipoca|amendoim|castanha|nozes|batata palha|snack|salgadinho|doritos|ruffles|pringles|geleia|mel\b|doce de|goiabada|sorvete|picol[eé]|congelad|lasanha|pizza|nuggets|empanado|batata frita|p[aã]o de forma|torrada|wafer|cookie)\b/]
];
function categoriaItem(desc){const t=" "+semAcento(String(desc||"")).toLowerCase()+" ";const t2=" "+String(desc||"").toLowerCase()+" ";
  for(const [c,re] of CAT_ITEM)if(re.test(t)||re.test(t2))return c;return "Outros"}

/* ---------- Estabelecimento: nome da lista que mais combina com o nome lido ---------- */
function normNome(s){return semAcento(String(s||"")).toUpperCase().replace(/[^A-Z0-9 ]/g," ").replace(/\b(LTDA|ME|EIRELI|SA|S A|EPP|IPATINGA|MG|COMERCIO|DE|DO|DA|DOS|DAS|E)\b/g," ").replace(/\s+/g," ").trim()}
const GENERICAS=new Set("SUPER SUPERM SUPERMERCADO SUPERMERCADOS MERCADO HIPER HIPERMERCADO ATACADO CASA COMERCIAL ALIMENTOS LOJA LOJAS DISTRIBUIDORA FARMACIA DROGARIA BAZAR MOVEIS UTILIDADES UTILID BEBIDAS GAS PEIXARIA HORTIFRUTI CAPPTA".split(" "));
function casarEstabelecimento(nome,lista){const n=normNome(nome);if(!n)return "";const pal=new Set(n.split(" ").filter(w=>w.length>=2&&!GENERICAS.has(w)));let best="",bs=0;
  for(const e of lista){const ws=normNome(e).split(" ").filter(w=>w.length>=2&&!GENERICAS.has(w)&&!/^\d+$/.test(w));if(!ws.length)continue;const hit=ws.filter(w=>pal.has(w)||w.length>=5&&[...pal].some(p=>p.length>=5&&lev(p,w)<=1)).length;const s=hit/ws.length;if(s>bs){bs=s;best=e}}
  return bs>=0.5?best:""}

if(typeof module!=="undefined")module.exports={arrumarValores,repararItens,parseNfceQr,parseReceiptText,parseItensTexto,parseSefazDoc,categoriaItem,casarEstabelecimento,parseQtd,parseValor,cnpjValid,fmtCnpj,unidade,CATEGORIAS_ITEM};
