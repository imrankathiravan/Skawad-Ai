import {DAYS,HEADERS,SAMPLE_CSV,inspectTimetable} from './timetable-import.mjs';
const id=name=>document.getElementById(name);
let rows=[], source='', revision=0;
const status=id('import-status'), file=id('csv-file');
const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
const el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
function reset(message='Tiada jadual dimuatkan.'){
  revision++; rows=[]; source=''; file.value=''; status.textContent=message; id('errors').hidden=true; id('error-list').replaceChildren();
  id('teachers').textContent='0';id('classes').textContent='0';id('lessons').textContent='0';id('current-source').textContent='Tiada fail disemak.';
  buildEntities();
}
function load(text,label){
  rows=[];source='';const result=inspectTimetable(text);
  id('errors').hidden=!result.errors.length;
  id('error-list').replaceChildren(...result.errors.slice(0,50).map(e=>el('li',(e.line?'Baris '+e.line+': ':'')+e.message)));
  if(result.errors.length>50)id('error-list').append(el('li','… '+(result.errors.length-50)+' lagi isu.'));
  if(result.errors.length){status.textContent=result.errors.length+' isu. Jadual tidak diterima.';id('current-source').textContent='Import belum sah.';for(const k of ['teachers','classes','lessons'])id(k).textContent='0';buildEntities();return;}
  rows=result.rows;source=label;
  for(const k of ['teachers','classes','lessons'])id(k).textContent=String(result.counts[k]);
  status.textContent='Lulus semakan format dan pertindihan. Pratonton sahaja; tiada rekod diterbitkan.';
  id('current-source').textContent=source;buildEntities();
}
function buildEntities(){
  const mode=id('view').value;
  const key=mode==='teacher'?'teacherCode':'classCode',name=mode==='teacher'?'teacherName':'className';
  const select=id('entity'),prev=select.value, map=new Map(rows.map(r=>[r[key],r[name]]));
  id('entity-label').firstChild.textContent=mode==='teacher'?'Guru':'Kelas';
  select.replaceChildren(option('',mode==='teacher'?'Semua guru':'Semua kelas'),...[...map.entries()].sort((a,b)=>a[1].localeCompare(b[1])).map(([code,label])=>option(code,label+' · '+code)));
  if(map.has(prev))select.value=prev;
  render();
}
function render(){
  const mode=id('view').value, code=id('entity').value, session=id('session').value,day=id('day').value;
  const selected=rows.filter(r=>(!code||r[mode==='teacher'?'teacherCode':'classCode']===code)&&(!session||r.session===session)&&(!day||r.weekday===Number(day)));
  id('filtered-count').textContent=selected.length+' waktu dipaparkan';
  const host=id('schedule');host.replaceChildren();
  if(!rows.length){host.append(el('div','Sila import CSV atau muat data rekaan untuk melihat jadual.','empty-all'));return;}
  if(!selected.length){host.append(el('div','Tiada waktu pengajaran untuk pilihan ini.','empty-all'));return;}
  for(const [index,title] of DAYS.entries()){
    if(day&&Number(day)!==index+1)continue;
    const column=el('section','','day-column');column.append(el('h3',title));
    const lessons=selected.filter(r=>r.weekday===index+1);
    if(!lessons.length)column.append(el('p','Tiada waktu','empty'));
    for(const r of lessons){
      const card=el('article','','lesson'+(r.session==='Petang'?' petang':''));
      card.append(el('time',r.startTime+' – '+r.endTime),el('strong',r.subjectName),el('span',r.className),el('span',r.teacherName),el('span','Sesi '+r.session+' · Waktu '+r.period));
      column.append(card);
    }
    host.append(column);
  }
}
file.addEventListener('change',async()=>{
  const selected=file.files?.[0], current=++revision;
  if(!selected)return;
  rows=[];source='';id('errors').hidden=true;id('error-list').replaceChildren();for(const k of ['teachers','classes','lessons'])id(k).textContent='0';id('current-source').textContent='Menyemak fail…';buildEntities();
  if(!/\.csv$/i.test(selected.name)||selected.size>750000){reset('Pilih fail CSV yang tidak melebihi 750 KB.');return;}
  try {const text=await selected.text();if(current===revision)load(text,'Fail CSV tempatan');}
  catch{if(current===revision)reset('Fail tidak dapat dibaca.');}
});
id('sample').addEventListener('click',()=>{revision++;file.value='';load(SAMPLE_CSV,'Contoh rekaan SKAWAD');});
id('clear').addEventListener('click',()=>reset());
id('template').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([HEADERS.join(',')+'\n'],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='skawad-jadual-template.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
id('view').addEventListener('change',buildEntities);
for(const key of ['entity','session','day'])id(key).addEventListener('change',render);
load(SAMPLE_CSV,'Contoh rekaan SKAWAD');
