// Preview-only import: no network, storage, real accounts or database writes.
export const HEADERS = ['teacher_code','teacher_name','class_code','class_name','subject_code','subject_name','session','weekday','period_no','start_time','end_time'];
export const DAYS = ['Isnin','Selasa','Rabu','Khamis','Jumaat'];
const aliases = new Map([['1',1],['2',2],['3',3],['4',4],['5',5],...DAYS.map((d,i)=>[d.toLowerCase(),i+1]), ...['monday','tuesday','wednesday','thursday','friday'].map((d,i)=>[d,i+1])]);
const minute = value => { if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null; const [h,m]=value.split(':').map(Number); return h*60+m; };
const code = value => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(value);
const label = value => value.length>0 && value.length<=120 && !/[\u0000-\u001f\u007f]/u.test(value);
export function parseCSV(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 750000) throw Error('Had fail ialah 750 KB.');
  text=text.replace(/^\uFEFF/,'');
  const entries=[]; let field='', row=[], quoted=false, closed=false, line=1, start=1;
  const addField=()=>{row.push(field.trim());field='';closed=false};
  const addRow=()=>{addField();if(row.some(Boolean))entries.push({line:start,fields:row});row=[];if(entries.length>5001)throw Error('Had ialah 5,000 baris pengajaran.');};
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else{field+=ch;if(ch==='\n')line++;}continue;}
    if(ch==='"'){if(field || closed)throw Error('Tanda petik tidak sah pada baris '+line+'.');quoted=true;continue;}
    if(ch===','){addField();continue;}
    if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;addRow();start=++line;continue;}
    if(closed && !/\s/.test(ch))throw Error('Aksara selepas tanda petik pada baris '+line+'.');
    if(!closed)field+=ch;
  }
  if(quoted)throw Error('Tanda petik tidak ditutup pada baris '+start+'.');
  if(field || row.length || closed)addRow();
  return entries;
}

export function inspectTimetable(csv) {
  const errors=[], rows=[];
  const fail=(line,message)=>errors.push({line,message});
  let entries;
  try { entries=parseCSV(csv); } catch(e) {return {rows,errors:[{line:0,message:e.message}],counts:{teachers:0,classes:0,lessons:0}};}
  const head=entries.shift();
  if(!head || head.fields.length!==HEADERS.length || new Set(head.fields).size!==HEADERS.length || HEADERS.some(h=>!head.fields.includes(h))) {
    fail(head?.line||1,'Lajur mesti sepadan dengan templat CSV.'); return {rows,errors,counts:{teachers:0,classes:0,lessons:0}};
  }
  const pos=Object.fromEntries(head.fields.map((v,i)=>[v,i]));
  const teachers=new Map(), classes=new Map(), subjects=new Map(), periods=new Map();
  const matchIdentity=(map,id,name,line,type)=>{
    if(map.has(id)&&map.get(id)!==name)fail(line,'Kod '+type+' '+id+' mempunyai nama berlainan.');
    else map.set(id,name);
  };
  for(const entry of entries){
    const {line,fields}=entry;
    if(fields.length!==HEADERS.length){fail(line,'Bilangan lajur tidak sepadan.');continue;}
    const raw=Object.fromEntries(HEADERS.map(h=>[h,fields[pos[h]]]));
    const ids=[raw.teacher_code,raw.class_code,raw.subject_code],names=[raw.teacher_name,raw.class_name,raw.subject_name];
    const session=({pagi:'Pagi',petang:'Petang',morning:'Pagi',afternoon:'Petang'})[raw.session.toLowerCase()];
    const weekday=aliases.get(raw.weekday.toLowerCase()); const period=/^[1-9]\d?$/.test(raw.period_no)?Number(raw.period_no):null;
    const start=minute(raw.start_time),end=minute(raw.end_time);
    if(!ids.every(code)||!names.every(label)){fail(line,'Kod atau nama guru, kelas atau subjek tidak sah.');continue;}
    if(!session||!weekday||!period||start===null||end===null||end<=start){fail(line,'Semak sesi, hari, nombor waktu dan masa mula/tamat (HH:MM).');continue;}
    const [teacherCode,classCode,subjectCode]=ids.map(x=>x.toUpperCase());
    const teacherName=raw.teacher_name,className=raw.class_name,subjectName=raw.subject_name;
    matchIdentity(teachers,teacherCode,teacherName,line,'guru');
    matchIdentity(classes,classCode,className+' / '+session,line,'kelas');
    matchIdentity(subjects,subjectCode,subjectName,line,'subjek');
    const key=[session,weekday,period].join('|'), range=[start,end].join('|'), existing=periods.get(key);
    if(existing && existing.range!==range)fail(line,'Waktu '+period+' bagi sesi dan hari ini mempunyai masa berlainan (baris '+existing.line+').');
    else if(!existing)periods.set(key,{session,weekday,period,start,end,range,line});
    rows.push({line,teacherCode,teacherName,classCode,className,subjectCode,subjectName,session,weekday,period,start,end,startTime:raw.start_time,endTime:raw.end_time});
  }
  if(!entries.length)fail(1,'Tiada baris pengajaran.');
  const overlaps=(items, grouping, kind)=>{
    const groups=new Map();
    for(const item of items){const key=grouping(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
    for(const group of groups.values()){
      group.sort((a,b)=>a.start-b.start||a.end-b.end||a.line-b.line);
      let blocking=null;
      for(const item of group){
        if(blocking && item.start<blocking.end)fail(item.line,kind+' bertindih dengan baris '+blocking.line+'.');
        if(!blocking || item.end>blocking.end)blocking=item;
      }
    }
  };
  overlaps(rows,r=>r.teacherCode+'|'+r.weekday,'Jadual guru');
  overlaps(rows,r=>r.classCode+'|'+r.weekday,'Jadual kelas');
  overlaps([...periods.values()],r=>r.session+'|'+r.weekday,'Waktu sesi');
  // Numbering and clock-time order must agree within each session/day.
  const grouped=new Map();for(const p of periods.values()){let key=p.session+'|'+p.weekday;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(p);}
  for(const group of grouped.values()){group.sort((a,b)=>a.period-b.period);for(let i=1;i<group.length;i++)if(group[i].start<group[i-1].start)fail(group[i].line,'Nombor waktu tidak mengikut turutan masa.');}
  rows.sort((a,b)=>a.weekday-b.weekday||a.start-b.start||a.classCode.localeCompare(b.classCode)||a.teacherCode.localeCompare(b.teacherCode));
  return {rows,errors,counts:{teachers:teachers.size,classes:classes.size,lessons:rows.length}};
}

export const SAMPLE_CSV = [
  HEADERS.join(','),
  'T01,Cikgu Rekaan A,2A,2 Amanah,BM,Bahasa Melayu,Pagi,Isnin,1,07:30,08:00',
  'T02,Cikgu Rekaan B,2B,2 Bestari,MT,Matematik,Pagi,Isnin,1,07:30,08:00',
  'T01,Cikgu Rekaan A,2A,2 Amanah,BM,Bahasa Melayu,Pagi,Isnin,2,08:00,08:30',
  'T03,Cikgu Rekaan C,2A,2 Amanah,SC,Sains,Pagi,Isnin,3,08:30,09:00',
  'T02,Cikgu Rekaan B,2B,2 Bestari,MT,Matematik,Pagi,Selasa,1,07:30,08:00',
  'T01,Cikgu Rekaan A,2B,2 Bestari,BM,Bahasa Melayu,Pagi,Selasa,2,08:00,08:30',
  'T03,Cikgu Rekaan C,2A,2 Amanah,SC,Sains,Pagi,Rabu,1,07:30,08:00',
  'T04,Cikgu Rekaan D,4A,4 Amanah,MT,Matematik,Petang,Isnin,1,13:10,13:40',
  'T04,Cikgu Rekaan D,4A,4 Amanah,MT,Matematik,Petang,Khamis,2,13:40,14:10',
  'T03,Cikgu Rekaan C,2A,2 Amanah,SC,Sains,Pagi,Jumaat,2,08:00,08:30'
].join('\n')+'\n';
