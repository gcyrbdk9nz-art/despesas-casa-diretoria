/* Despesas Casa Diretoria: planilha .xlsx protegida, PDF e .zip — tudo gerado no aparelho, sem bibliotecas. */
"use strict";
(function(G){
const enc=new TextEncoder();

/* ---------- SHA-256 (código de verificação) ---------- */
async function sha256Hex(data){const b=typeof data==="string"?enc.encode(data):data;
  const h=await crypto.subtle.digest("SHA-256",b);return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,"0")).join("")}

/* ---------- ZIP (sem compressão) ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
function zip(files){
  const d=new Date(),time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  const parts=[],central=[];let off=0;
  for(const f of files){
    const nm=enc.encode(f.name),data=typeof f.data==="string"?enc.encode(f.data):f.data,crc=crc32(data),sz=data.length;
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,time,true);h.setUint16(12,date,true);
    h.setUint32(14,crc,true);h.setUint32(18,sz,true);h.setUint32(22,sz,true);h.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(h.buffer),nm,data);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,time,true);c.setUint16(14,date,true);
    c.setUint32(16,crc,true);c.setUint32(20,sz,true);c.setUint32(24,sz,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+sz;
  }
  const cd=central.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cd,true);e.setUint32(16,off,true);
  const all=[...parts,...central,new Uint8Array(e.buffer)],out=new Uint8Array(all.reduce((s,x)=>s+x.length,0));let p=0;for(const x of all){out.set(x,p);p+=x.length}
  return out;
}

/* ---------- Utilidades ---------- */
const r2=n=>Math.round((+n||0)*100)/100;
const MESES=["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const mesNome=ym=>{const [y,m]=ym.split("-");return `${MESES[+m-1]}/${y}`};
const dataBr=iso=>{const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return m?`${m[3]}/${m[2]}/${m[1]}`:""};
const brl=n=>(+n||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const semAc=t=>String(t||"").normalize("NFD").replace(/[̀-ͯ]/g,"");
const chaveItem=d=>semAc(d).toUpperCase().replace(/[^A-Z0-9%,.]+/g," ").replace(/\s+/g," ").trim();
function situacao(n){
  if(n.cancelada) return {txt:"Cancelada: "+(n.cancelada.motivo||""),cod:"canc"};
  const its=n.itens||[];if(!its.length) return {txt:"Itens não lidos (ver foto)",cod:"sem"};
  const soma=r2(its.reduce((s,i)=>s+i.total,0)),dif=r2(soma-(n.desconto||0)-n.total);
  if(Math.abs(dif)<0.011) return {txt:"OK: soma dos itens confere",cod:"ok",soma,dif:0};
  return {txt:`Divergente: soma dos itens R$ ${brl(soma)}${n.desconto?` − desconto R$ ${brl(n.desconto)}`:""}, diferença R$ ${brl(dif)}`,cod:"div",soma,dif};
}

/* Estatísticas: por item, categoria, estabelecimento e mês */
function estatisticas(notas){
  const ativas=notas.filter(n=>!n.cancelada);
  const itens=new Map(),cats=new Map(),ests=new Map();let total=0,nItens=0;
  for(const n of ativas){total+=n.total;const e=n.estabelecimento||"(sem nome)";const es=ests.get(e)||{nome:e,total:0,notas:0};es.total+=n.total;es.notas++;ests.set(e,es);
    for(const i of n.itens||[]){nItens++;const k=chaveItem(i.desc);const it=itens.get(k)||{desc:i.desc,un:i.un,qtd:0,total:0,vezes:0,cat:i.cat};
      it.qtd+=i.qtd;it.total+=i.total;it.vezes++;itens.set(k,it);
      const c=cats.get(i.cat||"Outros")||{nome:i.cat||"Outros",total:0,itens:0};c.total+=i.total;c.itens++;cats.set(c.nome,c)}}
  const ord=m=>[...m.values()].sort((a,b)=>b.total-a.total);
  return {total:r2(total),notas:ativas.length,nItens,itens:ord(itens),cats:ord(cats),ests:ord(ests)};
}
function meses(notas,ate,qtd){ // últimos "qtd" meses até "ate" (AAAA-MM)
  const [y,m]=ate.split("-").map(Number);const out=[];for(let k=qtd-1;k>=0;k--){const d=new Date(y,m-1-k,1);out.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`)}
  const primeiro=notas.filter(n=>!n.cancelada).map(n=>n.data.slice(0,7)).sort()[0]||ate;
  return out.filter(x=>x>=primeiro);
}

/* ---------- XLSX ---------- */
const xesc=v=>String(v??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const col=i=>{let s="";i++;while(i){const r=(i-1)%26;s=String.fromCharCode(65+r)+s;i=Math.floor((i-1)/26)}return s};
function serial(iso){const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})/);return m?(Date.UTC(+m[1],+m[2]-1,+m[3])-Date.UTC(1899,11,30))/86400000:null}
/* estilos (índices de cellXfs) */
const S={txt:0,data:1,din:2,head:3,qtd:4,totDin:5,totTxt:6,titulo:7,gDin:8,gTxt:9,pct:10,alerta:11,nota:12,ok:13,int:14,dinB:15,sub:16,txtB:17,wrap:18};
const STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="#,##0.000"/><numFmt numFmtId="167" formatCode="0.0%"/></numFmts>
<fonts count="8"><font><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="16"/><color rgb="FF5A2233"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FFB00020"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="9"/><color rgb="FF6B6B6B"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="10"/><color rgb="FF1E7A46"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FF5A2233"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5A2233"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF6E7C8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2B1A12"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FFC9A46A"/></top><bottom style="thin"><color rgb="FFC9A46A"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="19">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="165" fontId="1" fillId="4" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="1" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0"/></styleSheet>`;

/* Planilha simples: linhas = arrays de células {v, s, t:"n"|"s"|"d"} */
class Aba{
  constructor(nome,larguras){this.nome=nome;this.larg=larguras;this.rows=[];this.merges=[];this.bars=[];this.freeze=0}
  linha(cells,alt){this.rows.push({cells,alt});return this.rows.length}
  vazia(){this.rows.push({cells:[]});return this.rows.length}
  xml(prot){
    let sd="";
    this.rows.forEach((r,k)=>{const n=k+1;let cs="";
      r.cells.forEach((c,i)=>{if(c==null||c==="")return;if(typeof c!=="object")c={v:c};if(c.v===""||c.v==null)return;const ref=col(i)+n;
        if(c.t==="d"){const s=serial(c.v);cs+=s!=null?`<c r="${ref}" s="${c.s??S.data}"><v>${s}</v></c>`:`<c r="${ref}" t="inlineStr" s="${c.s??0}"><is><t>${xesc(c.v)}</t></is></c>`;return}
        if(typeof c.v==="number"&&isFinite(c.v)){cs+=`<c r="${ref}" s="${c.s??S.din}"><v>${c.v}</v></c>`;return}
        cs+=`<c r="${ref}" t="inlineStr" s="${c.s??0}"><is><t xml:space="preserve">${xesc(c.v)}</t></is></c>`});
      sd+=`<row r="${n}"${r.alt?` ht="${r.alt}" customHeight="1"`:""}>${cs}</row>`});
    const cols=this.larg.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join("");
    const pane=this.freeze?`<pane ySplit="${this.freeze}" topLeftCell="A${this.freeze+1}" activePane="bottomLeft" state="frozen"/>`:"";
    const merges=this.merges.length?`<mergeCells count="${this.merges.length}">${this.merges.map(m=>`<mergeCell ref="${m}"/>`).join("")}</mergeCells>`:"";
    const cf=this.bars.map((rng,k)=>`<conditionalFormatting sqref="${rng}"><cfRule type="dataBar" priority="${k+1}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFC98B5A"/></dataBar></cfRule></conditionalFormatting>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${cols}</cols><sheetData>${sd}</sheetData>${prot}${merges}${cf}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
}

/* Proteção: só o hash da senha vai no arquivo (SHA-512, 100.000 voltas). A senha não está no app. */
const PROT={salt:"nUAAfsdDhSan8OVXxS59Dg==",hash:"WEFFAJPbqIy8gqX6PC2O2hBbshACmoJqziX0EYgPcYulfawY7qFX327KuHucfFmU0P3Z+iZocEZKWLad7i9Nrg==",spin:100000};
const sheetProt=`<sheetProtection algorithmName="SHA-512" hashValue="${PROT.hash}" saltValue="${PROT.salt}" spinCount="${PROT.spin}" sheet="1" objects="1" scenarios="1" selectLockedCells="0" selectUnlockedCells="0"/>`;
const bookProt=`<workbookProtection workbookAlgorithmName="SHA-512" workbookHashValue="${PROT.hash}" workbookSaltValue="${PROT.salt}" workbookSpinCount="${PROT.spin}" lockStructure="1"/>`;

/* opts: {notas (todas do histórico), periodo "AAAA-MM", geradoEm Date, usuaria, fotoNome(n), log[]} */
function montarXlsx(o){
  const todas=o.notas.slice().sort((a,b)=>(a.data+(a.hora||"")).localeCompare(b.data+(b.hora||""))||String(a.criadoEm).localeCompare(String(b.criadoEm)));
  const doMes=todas.filter(n=>n.data.slice(0,7)===o.periodo);
  const ativas=doMes.filter(n=>!n.cancelada);
  const ger=o.geradoEm.toLocaleString("pt-BR");
  const titulo=(aba,t,ncols)=>{aba.linha([{v:t,s:S.titulo}],26);aba.merges.push(`A1:${col(ncols-1)}1`);
    aba.linha([{v:`Período: ${mesNome(o.periodo)} · Gerado em ${ger}${o.usuaria?" por "+o.usuaria:""} · Somente leitura (planilha protegida)`,s:S.nota}]);aba.merges.push(`A2:${col(ncols-1)}2`);aba.vazia()};
  const abas=[];

  // 1) Itens, nota por nota, com o total de cada nota no fim
  const H1=["Nota","Data","Hora","Estabelecimento","CNPJ","Item (como está na nota)","Qtd","Un","Vl. unit. (R$)","Vl. total (R$)","Categoria","Conferência"];
  const a1=new Aba("Itens",[6,11,6,26,19,40,9,5,12,13,18,44]);titulo(a1,"Despesas Casa Diretoria · Itens comprados, nota por nota",H1.length);
  a1.linha(H1.map(h=>({v:h,s:S.head})),30);a1.freeze=4;
  let seq=0,geral=0;
  for(const n of ativas){seq++;const sit=situacao(n);
    const base=[{v:seq,s:S.int},{v:n.data,t:"d"},n.hora||"",n.estabelecimento||"",n.cnpj||""];
    if(!(n.itens||[]).length)a1.linha([...base,{v:"(itens não lidos: conferir pela foto)",s:S.nota},"","","","","",""]);
    for(const i of n.itens||[])a1.linha([...base,i.desc,{v:i.qtd,s:S.qtd},i.un,{v:i.vunit,s:S.din},{v:i.total,s:S.din},i.cat||"",i.conferir?{v:"conferir na foto",s:S.alerta}:""]);
    if(n.desconto)a1.linha([...base,{v:"Desconto na nota",s:S.nota},"","","",{v:-n.desconto,s:S.din},"",""]);
    a1.linha([{v:"",s:S.totTxt},{v:"",s:S.totTxt},{v:"",s:S.totTxt},{v:`TOTAL DA NOTA ${seq} · ${n.estabelecimento||""} · ${dataBr(n.data)}`,s:S.totTxt},{v:"",s:S.totTxt},{v:`${(n.itens||[]).length} ${(n.itens||[]).length===1?"item":"itens"}`,s:S.totTxt},{v:"",s:S.totTxt},{v:"",s:S.totTxt},{v:"",s:S.totTxt},{v:n.total,s:S.totDin},{v:"",s:S.totTxt},{v:sit.txt,s:S.totTxt}]);
    a1.vazia();geral+=n.total;}
  if(!ativas.length)a1.linha([{v:"Nenhuma nota neste período.",s:S.nota}]);
  a1.linha([{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:`TOTAL GERAL · ${ativas.length} ${ativas.length===1?"nota":"notas"}`,s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:r2(geral),s:S.gDin},{v:"",s:S.gTxt},{v:"",s:S.gTxt}],20);
  abas.push(a1);

  // 2) Notas (uma linha por nota)
  const H2=["Nota","Data","Hora","Estabelecimento","Razão social lida","CNPJ","Nº NFC-e","Chave de acesso","Qtde itens","Soma itens (R$)","Desconto (R$)","Total da nota (R$)","Diferença (R$)","Forma de pagamento","Situação","Foto (no .zip)","Observação"];
  const a2=new Aba("Notas",[6,11,6,26,26,19,10,47,9,13,11,14,12,18,34,46,30]);titulo(a2,"Notas registradas",H2.length);
  a2.linha(H2.map(h=>({v:h,s:S.head})),30);a2.freeze=4;seq=0;
  for(const n of doMes){const sit=situacao(n);const soma=r2((n.itens||[]).reduce((s,i)=>s+i.total,0));
    a2.linha([{v:n.cancelada?"—":++seq,s:S.int},{v:n.data,t:"d"},n.hora||"",n.estabelecimento||"",n.razao||"",n.cnpj||"",n.numero||"",n.chave||"",{v:(n.itens||[]).length,s:S.int},{v:soma,s:S.din},{v:n.desconto||0,s:S.din},{v:n.total,s:S.dinB},{v:sit.dif||0,s:S.din},n.pagamento||"",{v:sit.txt,s:sit.cod==="ok"?S.ok:sit.cod==="canc"||sit.cod==="div"?S.alerta:S.txt},o.fotoNome(n)||"",n.obs||""])}
  a2.vazia();a2.linha(["","","",{v:"TOTAL (sem canceladas)",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:"",s:S.gTxt},{v:r2(geral),s:S.gDin}]);
  abas.push(a2);

  // 3) Painel do mês
  const st=estatisticas(doMes);const ante=(()=>{const [y,m]=o.periodo.split("-").map(Number);const d=new Date(y,m-2,1);const p=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;return estatisticas(todas.filter(n=>n.data.slice(0,7)===p))})();
  const a3=new Aba("Painel",[34,12,7,14,15,10,4,26,15,10]);titulo(a3,`Painel · ${mesNome(o.periodo)}`,10);
  const varP=(a,b)=>b>0?(a-b)/b:"";
  a3.linha([{v:"Resumo",s:S.sub}]);
  a3.linha([{v:"Total gasto no mês (R$)",s:S.txtB},{v:st.total,s:S.dinB}]);
  a3.linha([{v:"Mês anterior (R$)",s:S.txt},{v:ante.total,s:S.din},"",{v:"Variação",s:S.txt},{v:varP(st.total,ante.total),s:S.pct}]);
  a3.linha([{v:"Notas",s:S.txt},{v:st.notas,s:S.int}]);
  a3.linha([{v:"Itens comprados (linhas)",s:S.txt},{v:st.nItens,s:S.int}]);
  a3.linha([{v:"Valor médio por nota (R$)",s:S.txt},{v:st.notas?r2(st.total/st.notas):0,s:S.din}]);
  a3.vazia();
  let r0=a3.linha([{v:"Maiores gastos por item",s:S.sub},"","","","","","",{v:"Gastos por categoria",s:S.sub}]);
  a3.linha(["Item","Qtd","Un","Preço médio","Total (R$)","% do mês","","Categoria","Total (R$)","% do mês"].map(h=>h?{v:h,s:S.head}:""),28);
  const top=st.itens.slice(0,20),cats=st.cats;const nl=Math.max(top.length,cats.length,1);const ini=r0+2;
  for(let k=0;k<nl;k++){const it=top[k],c=cats[k];
    a3.linha([it?it.desc:"",it?{v:r2(it.qtd*1000)/1000,s:S.qtd}:"",it?it.un:"",it?{v:it.qtd?Math.round(it.total/it.qtd*100)/100:0,s:S.din}:"",it?{v:r2(it.total),s:S.din}:"",it?{v:st.total?it.total/st.total:0,s:S.pct}:"","",c?c.nome:"",c?{v:r2(c.total),s:S.din}:"",c?{v:st.total?c.total/st.total:0,s:S.pct}:""])}
  if(top.length)a3.bars.push(`E${ini}:E${ini+top.length-1}`);if(cats.length)a3.bars.push(`I${ini}:I${ini+cats.length-1}`);
  a3.vazia();
  r0=a3.linha([{v:"Gastos por estabelecimento",s:S.sub}]);
  a3.linha(["Estabelecimento","Notas","","","Total (R$)","% do mês"].map(h=>h?{v:h,s:S.head}:""));
  st.ests.forEach(e=>a3.linha([e.nome,{v:e.notas,s:S.int},"","",{v:r2(e.total),s:S.din},{v:st.total?e.total/st.total:0,s:S.pct}]));
  if(st.ests.length)a3.bars.push(`E${r0+2}:E${r0+1+st.ests.length}`);
  abas.push(a3);

  // 4) Mês a mês (até 12 meses)
  const ms=meses(todas,o.periodo,12);
  const porMes=Object.fromEntries(ms.map(m=>[m,estatisticas(todas.filter(n=>n.data.slice(0,7)===m))]));
  const a4=new Aba("Mês a mês",[30,...ms.map(()=>12),12,11]);titulo(a4,"Comparativo mês a mês",ms.length+3);
  a4.linha([{v:"Por categoria (R$)",s:S.sub}]);
  const hdr=["Categoria",...ms.map(mesNome),"Total","Var. último mês"];a4.linha(hdr.map(h=>({v:h,s:S.head})));
  const catsAll=[...new Set(ms.flatMap(m=>porMes[m].cats.map(c=>c.nome)))].sort((a,b)=>ms.reduce((s,m)=>s+((porMes[m].cats.find(c=>c.nome===b)||{}).total||0),0)-ms.reduce((s,m)=>s+((porMes[m].cats.find(c=>c.nome===a)||{}).total||0),0));
  const vOf=(m,nome,campo)=>((porMes[m][campo].find(c=>(c.nome||chaveItem(c.desc))===nome)||{}).total||0);
  const last=ms[ms.length-1],prev=ms[ms.length-2];
  for(const c of catsAll){const vals=ms.map(m=>r2(vOf(m,c,"cats")));a4.linha([c,...vals.map(v=>({v,s:S.din})),{v:r2(vals.reduce((s,v)=>s+v,0)),s:S.dinB},{v:prev?varP(vOf(last,c,"cats"),vOf(prev,c,"cats")):"",s:S.pct}])}
  {const vals=ms.map(m=>porMes[m].total);a4.linha([{v:"TOTAL DO MÊS",s:S.totTxt},...vals.map(v=>({v,s:S.totDin})),{v:r2(vals.reduce((s,v)=>s+v,0)),s:S.totDin},{v:prev?varP(porMes[last].total,porMes[prev].total):"",s:S.pct}])}
  a4.linha([{v:"Notas",s:S.txt},...ms.map(m=>({v:porMes[m].notas,s:S.int}))]);
  a4.vazia();
  a4.linha([{v:"Itens com maior gasto no período (R$)",s:S.sub}]);a4.linha(["Item",...ms.map(mesNome),"Total",""].map(h=>h?{v:h,s:S.head}:""));
  const tot=new Map();for(const m of ms)for(const it of porMes[m].itens){const k=chaveItem(it.desc);const x=tot.get(k)||{desc:it.desc,total:0};x.total+=it.total;tot.set(k,x)}
  for(const it of [...tot.values()].sort((a,b)=>b.total-a.total).slice(0,15)){const k=chaveItem(it.desc);
    const vals=ms.map(m=>r2((porMes[m].itens.find(x=>chaveItem(x.desc)===k)||{}).total||0));a4.linha([it.desc,...vals.map(v=>({v,s:S.din})),{v:r2(it.total),s:S.dinB}])}
  abas.push(a4);

  // 5) Auditoria
  const H5=["Nota","Data","Estabelecimento","Total (R$)","Situação","Origem dos itens","Registrada no app em","Enviada em","Código de verificação da nota (SHA-256)","SHA-256 da foto (confira com o arquivo do .zip)"];
  const a5=new Aba("Auditoria",[6,11,26,12,40,16,18,18,66,66]);titulo(a5,"Auditoria e verificação",H5.length);
  a5.linha(H5.map(h=>({v:h,s:S.head})),30);a5.freeze=4;seq=0;
  for(const n of doMes){const sit=situacao(n);a5.linha([{v:n.cancelada?"—":++seq,s:S.int},{v:n.data,t:"d"},n.estabelecimento||"",{v:n.total,s:S.din},{v:sit.txt,s:sit.cod==="ok"?S.ok:sit.cod==="sem"?S.txt:S.alerta},n.origem||"",n.criadoEm?new Date(n.criadoEm).toLocaleString("pt-BR"):"",n.enviadaEm?new Date(n.enviadaEm).toLocaleString("pt-BR"):"",n.registro||"",n.fotoSha||""])}
  a5.vazia();
  const avisos=["Como ler esta aba:",
    "• A nota é travada no aplicativo quando é salva: não pode ser editada nem apagada. Uma nota cancelada continua aqui, com o motivo.",
    "• Situação \"Divergente\": a soma dos itens lidos na foto não bate com o total da nota. Conferir pela foto (arquivo no .zip).",
    "• SHA-256 da foto: qualquer pessoa pode calcular o SHA-256 do arquivo da foto no .zip e comparar. Se a foto foi trocada ou editada, o código muda.",
    "• Código de verificação da nota: calculado no momento do registro a partir dos dados da nota, dos itens e da foto.",
    "• Esta planilha é protegida com senha (abas e estrutura). A proteção do Excel impede a edição comum, mas não é criptografia; o PDF enviado junto serve de cópia de referência."];
  avisos.forEach((t,k)=>{const r=a5.linha([{v:t,s:k?S.nota:S.txtB}]);a5.merges.push(`A${r}:J${r}`)});
  if(o.log&&o.log.length){a5.vazia();a5.linha([{v:"Histórico do aplicativo (deste período)",s:S.sub}]);a5.linha(["Quando","","Evento","","Detalhe"].map(h=>h?{v:h,s:S.head}:""));
    for(const e of o.log){const r=a5.linha([new Date(e.em).toLocaleString("pt-BR"),"",e.tipo,"",e.det||""]);a5.merges.push(`A${r}:B${r}`,`C${r}:D${r}`,`E${r}:J${r}`)}}
  abas.push(a5);

  // Arquivo
  const NS='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const files=[
    ["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${abas.map((a,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Despesas Casa Diretoria ${xesc(mesNome(o.periodo))}</dc:title><dc:creator>Despesas Casa Diretoria (app)</dc:creator><cp:keywords>somente leitura</cp:keywords><dcterms:created xsi:type="dcterms:W3CDTF">${o.geradoEm.toISOString().replace(/\.\d+Z$/,"Z")}</dcterms:created></cp:coreProperties>`],
    ["xl/workbook.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS}>${bookProt}<bookViews><workbookView activeTab="0"/></bookViews><sheets>${abas.map((a,i)=>`<sheet name="${xesc(a.nome)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((a,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${abas.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml",STYLES],
    ...abas.map((a,i)=>[`xl/worksheets/sheet${i+1}.xml`,a.xml(sheetProt)])
  ].map(([name,data])=>({name,data}));
  return zip(files);
}

/* ---------- PDF (texto, A4 retrato, Helvetica) ---------- */
function montarPdf(o){
  const W=595,H=842,M=36;const pages=[];let ops=[],y=0;
  const latin=s=>{let out="";for(const ch of String(s??"")){let c=ch.codePointAt(0);if(ch==="—"||ch==="–")c=45;else if(ch==="•")c=149;else if(ch==="“"||ch==="”")c=34;else if(ch==="’")c=39;else if(ch==="✓")c=118;else if(ch==="⚠")c=33;else if(c>255)c=63;
    const b=String.fromCharCode(c);out+=b==="("||b===")"||b==="\\"?"\\"+b:c<32||c>126?"\\"+c.toString(8).padStart(3,"0"):b}return out};
  const wid=(s,sz)=>String(s).length*sz*0.5;
  const corte=(s,sz,max)=>{s=String(s??"");if(wid(s,sz)<=max)return s;while(s.length&&wid(s+"…",sz)>max)s=s.slice(0,-1);return s+"…"};
  const T=(x,yy,s,sz=9,b=false,cor="0 0 0",dir=false)=>{const t=latin(s);const xx=dir?x-wid(s,sz)*1.02:x;ops.push(`BT ${cor} rg /${b?"F2":"F1"} ${sz} Tf ${xx.toFixed(1)} ${yy.toFixed(1)} Td (${t}) Tj ET`)};
  const R=(x,yy,w,h,cor)=>ops.push(`${cor} rg ${x} ${yy} ${w} ${h} re f`);
  const novaPag=()=>{if(ops.length)pages.push(ops);ops=[];y=H-M;
    R(0,H-30,W,30,"0.353 0.133 0.2");T(M,H-20,"Despesas Casa Diretoria",11,true,"1 1 1");T(W-M,H-20,`${mesNome(o.periodo)} · somente leitura`,9,false,"1 1 1",true);y=H-52};
  const precisa=h=>{if(y-h<M+20)novaPag()};
  const ativas=o.notas.filter(n=>n.data.slice(0,7)===o.periodo).sort((a,b)=>(a.data+(a.hora||"")).localeCompare(b.data+(b.hora||"")));
  const st=estatisticas(ativas);
  novaPag();
  T(M,y,"Relatório de compras · itens por nota",16,true,"0.353 0.133 0.2");y-=16;
  T(M,y,`Período: ${mesNome(o.periodo)} · gerado em ${o.geradoEm.toLocaleString("pt-BR")}${o.usuaria?" por "+o.usuaria:""}`,8,false,"0.4 0.4 0.4");y-=22;
  R(M,y-34,W-2*M,40,"0.965 0.906 0.784");
  T(M+10,y-8,"Total do mês",8,false,"0.35 0.35 0.35");T(M+10,y-24,"R$ "+brl(st.total),15,true);
  T(M+190,y-8,"Notas",8,false,"0.35 0.35 0.35");T(M+190,y-24,String(st.notas),15,true);
  T(M+280,y-8,"Itens",8,false,"0.35 0.35 0.35");T(M+280,y-24,String(st.nItens),15,true);
  T(M+370,y-8,"Divergências / sem itens",8,false,"0.35 0.35 0.35");T(M+370,y-24,String(ativas.filter(n=>!n.cancelada&&situacao(n).cod!=="ok").length),15,true);y-=52;
  const cx=[M,M+250,M+300,M+330,M+400,W-M];
  let seq=0;
  for(const n of ativas){const sit=situacao(n);precisa(60);
    if(n.cancelada){T(M,y,`NOTA CANCELADA · ${dataBr(n.data)} · ${n.estabelecimento||""} · R$ ${brl(n.total)} · motivo: ${n.cancelada.motivo||""}`,8,true,"0.69 0 0.13");y-=16;continue}
    seq++;R(M,y-4,W-2*M,15,"0.169 0.102 0.071");
    T(M+4,y,corte(`${seq}. ${dataBr(n.data)} ${n.hora||""} · ${n.estabelecimento||""}${n.cnpj?" · CNPJ "+n.cnpj:""}`,8.5,W-2*M-90),8.5,true,"1 1 1");T(W-M-4,y,"R$ "+brl(n.total),8.5,true,"1 1 1",true);y-=15;
    T(cx[0]+4,y,"Item",7,true,"0.4 0.4 0.4");T(cx[2]-4,y,"Qtd",7,true,"0.4 0.4 0.4",true);T(cx[2]+4,y,"Un",7,true,"0.4 0.4 0.4");T(cx[4]-4,y,"Vl. unit.",7,true,"0.4 0.4 0.4",true);T(cx[5]-4,y,"Vl. total",7,true,"0.4 0.4 0.4",true);y-=11;
    if(!(n.itens||[]).length){T(M+4,y,"Itens não lidos na foto: conferir pela foto da nota.",8,false,"0.4 0.4 0.4");y-=11}
    for(const i of n.itens||[]){precisa(12);T(cx[0]+4,y,corte(i.desc,8,240)+(i.conferir?"  (conferir)":""),8,false,i.conferir?"0.69 0 0.13":"0 0 0");
      T(cx[2]-4,y,String(i.qtd).replace(".",","),8,false,"0 0 0",true);T(cx[2]+4,y,i.un||"",8);T(cx[4]-4,y,brl(i.vunit),8,false,"0 0 0",true);T(cx[5]-4,y,brl(i.total),8,false,"0 0 0",true);y-=11}
    if(n.desconto){T(cx[0]+4,y,"Desconto",8,false,"0.4 0.4 0.4");T(cx[5]-4,y,"-"+brl(n.desconto),8,false,"0 0 0",true);y-=11}
    R(M,y-3,W-2*M,13,"0.965 0.906 0.784");T(M+4,y,corte(`Total da nota · ${sit.txt}`,8,W-2*M-90),8,true,sit.cod==="ok"?"0.118 0.478 0.275":"0.69 0 0.13");T(W-M-4,y,"R$ "+brl(n.total),8,true,"0 0 0",true);y-=22;
  }
  precisa(40);R(M,y-4,W-2*M,16,"0.169 0.102 0.071");T(M+4,y,`TOTAL GERAL · ${st.notas} notas`,9,true,"1 1 1");T(W-M-4,y,"R$ "+brl(st.total),9,true,"1 1 1",true);y-=30;
  // Resumo
  const tabela=(titulo,linhas,fmt)=>{precisa(40);T(M,y,titulo,11,true,"0.353 0.133 0.2");y-=14;for(const l of linhas){precisa(12);fmt(l);y-=11}y-=10};
  tabela("Maiores gastos por item",st.itens.slice(0,15),it=>{T(M+4,y,corte(it.desc,8,300),8);T(M+380,y,`${String(r2(it.qtd*1000)/1000).replace(".",",")} ${it.un||""}`,8,false,"0 0 0",true);T(W-M-4,y,"R$ "+brl(it.total),8,false,"0 0 0",true)});
  tabela("Gastos por categoria",st.cats,c=>{T(M+4,y,c.nome,8);const w=st.total?(c.total/st.total)*200:0;R(M+180,y-1,Math.max(1,w),7,"0.788 0.545 0.353");T(W-M-4,y,"R$ "+brl(c.total),8,false,"0 0 0",true)});
  const ms=meses(o.notas,o.periodo,6);
  tabela("Mês a mês (total)",ms,m=>{const v=estatisticas(o.notas.filter(n=>n.data.slice(0,7)===m)).total;T(M+4,y,mesNome(m),8);T(W-M-4,y,"R$ "+brl(v),8,false,"0 0 0",true)});
  precisa(30);T(M,y,"Documento gerado pelo aplicativo a partir das notas registradas. Códigos de verificação por nota na aba Auditoria da planilha.",7,false,"0.45 0.45 0.45");
  pages.push(ops);
  // Montagem
  const objs=[];const add=s=>{objs.push(s);return objs.length};
  const catalog=add(""),pagesId=add(""),f1=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),f2=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids=[];
  pages.forEach((p,i)=>{const body=p.concat([`BT 0.5 0.5 0.5 rg /F1 7 Tf ${W/2-20} 18 Td (${latin(`Página ${i+1} de ${pages.length}`)}) Tj ET`]).join("\n");
    const cs=add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cs} 0 R >>`))});
  objs[catalog-1]=`<< /Type /Catalog /Pages ${pagesId} 0 R >>`;objs[pagesId-1]=`<< /Type /Pages /Kids [${kids.map(k=>k+" 0 R").join(" ")}] /Count ${kids.length} >>`;
  let out="%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";const offs=[];
  objs.forEach((s,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${s}\nendobj\n`});
  const xref=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offs.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<< /Size ${objs.length+1} /Root ${catalog} 0 R /Info << /Title (${latin("Despesas Casa Diretoria "+mesNome(o.periodo))}) /Producer (Despesas Casa Diretoria) >> >>\nstartxref\n${xref}\n%%EOF`;
  const b=new Uint8Array(out.length);for(let i=0;i<out.length;i++)b[i]=out.charCodeAt(i)&255;return b;
}

G.Relatorio={montarXlsx,montarPdf,zip,sha256Hex,situacao,estatisticas,mesNome,dataBr,brl,r2};
})(typeof window!=="undefined"?window:globalThis);
