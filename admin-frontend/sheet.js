/* Excel (.xlsx) and CSV reader with no libraries — from the Duka app (js/stock-tools.js). */
// Minimal .xlsx reader (zip + XML) using the browser's own decompression; reads the first sheet.
async function readXlsx(buf){const dv=new DataView(buf),u8=new Uint8Array(buf),td=new TextDecoder();
 let e=u8.length-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('This is not an Excel (.xlsx) file');
 const files={};let p=dv.getUint32(e+16,true);
 for(let i=0,n=dv.getUint16(e+10,true);i<n&&dv.getUint32(p,true)===0x02014b50;i++){const nl=dv.getUint16(p+28,true);
  files[td.decode(u8.subarray(p+46,p+46+nl))]={m:dv.getUint16(p+10,true),cs:dv.getUint32(p+20,true),off:dv.getUint32(p+42,true)};p+=46+nl+dv.getUint16(p+30,true)+dv.getUint16(p+32,true)}
 const get=async n=>{const f=files[n];if(!f)return null;const s=f.off+30+dv.getUint16(f.off+26,true)+dv.getUint16(f.off+28,true),d=u8.subarray(s,s+f.cs);
  if(f.m===0)return td.decode(d);if(typeof DecompressionStream=='undefined')throw new Error('This browser cannot open Excel files. Save the sheet as CSV and import that.');
  return new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()};
 const xml=s=>new DOMParser().parseFromString(s,'application/xml'),tags=(n,t)=>[...n.getElementsByTagName(t)];
 const ss=[],sx=await get('xl/sharedStrings.xml');if(sx)tags(xml(sx),'si').forEach(si=>ss.push(tags(si,'t').map(t=>t.textContent).join('')));
 const sheet=files['xl/worksheets/sheet1.xml']?'xl/worksheets/sheet1.xml':Object.keys(files).find(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k));
 if(!sheet)throw new Error('No sheet found in this file');
 const col=r=>[...r.replace(/\d+/g,'')].reduce((a,ch)=>a*26+ch.charCodeAt(0)-64,0)-1;
 return tags(xml(await get(sheet)),'row').map(r=>{const row=[];tags(r,'c').forEach(c=>{const t=c.getAttribute('t'),v=tags(c,'v')[0];
  row[col(c.getAttribute('r')||'A')]=t=='s'?ss[+(v&&v.textContent)]:t=='inlineStr'?tags(c,'t').map(x=>x.textContent).join(''):(v?v.textContent:'')});
  return Array.from(row,x=>x??'')})}
function readCsv(text){text=text.replace(/^﻿/,'');const first=text.split(/\r?\n/)[0]||'',d=(first.split(';').length>first.split(',').length)?';':',';
 const rows=[];let row=[],f='',q=false;
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(q){if(ch=='"'){if(text[i+1]=='"'){f+='"';i++}else q=false}else f+=ch}
  else if(ch=='"')q=true;else if(ch==d){row.push(f);f=''}else if(ch=='\n'||ch=='\r'){if(ch=='\r'&&text[i+1]=='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=ch}
 if(f||row.length){row.push(f);rows.push(row)}return rows}
