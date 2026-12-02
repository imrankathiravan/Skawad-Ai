import { dateRange, expandDateWords, partialDate } from './interpret.js';
import { day, parse, toIso, displayDate, nameKey } from './presence-store.js';

const hadir = 'Hadir';
const absent = 'Tidak Hadir';
const names = ['januari','februari','mac','april','mei','jun','julai','ogos','september','oktober','november','disember'];
const aliases = { a: 'Amanah' };
const format = date => displayDate.format(parse(date));
const classLabel = ({year,classId}) => 'Tahun ' + year + ' ' + (aliases[classId] ? aliases[classId] + ' (' + AttendanceDemo.classes.find(item=>item.id===classId).name + ')' : AttendanceDemo.classes.find(item=>item.id===classId).name);
const repository = () => AttendanceDemo.createRepository(localStorage);
const attendanceIntent = /\bkehadiran\b|\bsemua\b[^.!?]*\bhadir\b|\b(?:tidak|tak) hadir\b/i;
const query = /^(?:apa(?:kah)?|adakah)\b|\b(?:siapa(?:kah)?|berapa(?:kah)?|semak|lihat|senarai(?:kan)?|tunjuk(?:kan)?|banding(?:kan)?|perbandingan|peratus|ringkasan)\b/i;
const action = /\b(?:rekod(?:kan)?|catat(?:kan)?|tandakan|kemas kini|betul(?:kan)?|ubah|tukar|hadir)\b/i;
const whole = /\b(?:seluruh sekolah|semua kelas|peringkat sekolah|sekolah keseluruhan|kehadiran sekolah)\b/i;
const compare = /\b(?:banding(?:kan)?|perbandingan)\b/i;
const classPattern = /\b(?:tahun|darjah)\s*(\d+)\s*(?:(?:kelas\s+)?(?:demo\s+)?([ab])\b|(amanah)\b)/gi;
const dateCue = /\b(?:hari ini|esok|lusa|minggu ini|bulan ini|\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}\s+[\p{L}]+\s+\d{4})\b/iu;

function scope(text, today, reading) {
    if (reading && !/\b(?:hari ini|esok|lusa|minggu ini)\b/i.test(text)) {
        const month = new RegExp('(?:^|\\b)(?:bulan\\s+)?(' + names.join('|') + ')\\s+(\\d{4})\\b', 'i');
        const match = text.match(month);
        if (/\bbulan ini\b/i.test(text) || (match && !/\d\s+$/.test(text.slice(0, match.index)))) {
            if (/\bbulan ini\b/i.test(text) && (match || /\d{4}-\d{2}-\d{2}|\d{1,2}[/]\d{1,2}[/]\d{4}/.test(text))) return {error:'Nyatakan satu tempoh carian.'};
            const year = match ? Number(match[2]) : Number(today.slice(0,4));
            if (year < 1 || year > 9998) return {error:'Nyatakan tahun yang sah.'};
            const m = match ? names.indexOf(match[1].toLowerCase()) + 1 : Number(today.slice(5,7));
            const start = year.toString().padStart(4,'0') + '-' + String(m).padStart(2,'0') + '-01';
            const next = m === 12 ? (year + 1) + '-01-01' : start.slice(0,5) + String(m+1).padStart(2,'0') + '-01';
            return {start, end:toIso(parse(next) - day)};
        }
    }
    return dateRange(text, today, reading);
}

function matchPupils(text, pupils) {
    const names = text.split(/\s*(?:,|\bdan\b|&)\s*/i).map(name=>nameKey(name.replace(/[.!?]+$/,'').trim())).filter(Boolean);
    if (!names.length) return {error:'Nyatakan nama murid daripada senarai kelas.'};
    const ids = [];
    for (const token of names) {
        const exact = pupils.filter(pupil => nameKey(pupil.name) === token);
        const matches = exact.length ? exact : pupils.filter(pupil => {
            const parts = nameKey(pupil.name).split(' ');
            return (' ' + parts.join(' ') + ' ').includes(' ' + token + ' ') ||
                (/^\d+$/.test(token) && Number(parts.at(-1)) === Number(token));
        });
        if (matches.length !== 1) {
            const error = matches.length ?
                '“' + token + '” sepadan dengan beberapa murid. Gunakan nama penuh.' :
                '“' + token + '” tiada dalam senarai kelas. Gunakan nama daripada senarai kelas.';
            return {error: error + ' Pilihan: ' + (matches.length ? matches : pupils).map(pupil=>pupil.name).join(', ') + '.'};
        }
        ids.push(matches[0].id);
    }
    return {ids:[...new Set(ids)]};
}

export function attendanceRequest(text, draft = null, today = AttendanceDemo.today()) {
    text=expandDateWords(text);
    const implicitQuery = /\bkehadiran\b/i.test(text) && /\b(?:tahun|darjah)\s*[1-6]\b/i.test(text) && /\?\s*$/.test(text) &&
        !/\b(?:semua hadir|tidak hadir|tak hadir)\b/i.test(text);
    const rosterEdit = /\b(?:murid|tahun|darjah)\b/i.test(text) && /\bhadir\b/i.test(text) &&
        /\b(?:tukar|ubah|betulkan|tandakan|kemas kini)\b/i.test(text);
    const starts = rosterEdit || attendanceIntent.test(text) && (query.test(text) || action.test(text) || whole.test(text) || implicitQuery);
    if (!draft && !starts) return null;
    if (draft?.field==='year') {
        const year=/^(?:tahun\s+)?(\d{4})[.!]?$/i.exec(text.trim());
        if (!year && !dateCue.test(text)) return {message:'Nyatakan tahun atau tarikh lengkap untuk rekod kehadiran.',draft};
        text=draft.text.replace(partialDate,(_,value)=>year ? value+' '+year[1] : text);
    } else if (draft) text = draft.text + ' ; ' + text;
    const reading = implicitQuery || query.test(text);
    if (!reading && /\b(?:jangan|mungkin|belum pasti|tidak pasti)\b/i.test(text)) {
        return {message:'Nyatakan arahan dan status yang pasti sebelum menyediakan rekod.'};
    }
    const extracted = [...text.matchAll(classPattern)].map(match=>({year:Number(match[1]),classId:(match[2] || 'a').toLowerCase()}));
    const classes = extracted.filter((item,index)=>extracted.findIndex(row=>row.year===item.year && row.classId===item.classId)===index);
    const all = whole.test(text);
    const ask = (message,field,known={}) => ({message, draft:{text,field,task:reading?'query':'record',...known}});
    if (classes.some(item=>item.year < 1 || item.year > 6)) return {message:'Pilih Tahun 1 hingga Tahun 6 dan kelas demo yang sah.'};
    if (!classes.length && !(reading && all)) return ask('Kelas mana? Nyatakan tahun dan kelas, contohnya Tahun 2 Amanah (Kelas Demo A) atau Tahun 2 Kelas Demo B.','class');
    if ((classes.length > 1 && (!reading || !compare.test(text))) || (all && classes.length)) return {message:'Nyatakan satu kelas, atau gunakan “bandingkan” untuk membuat perbandingan antara kelas.'};
    if (compare.test(text) && classes.length < 2) return ask('Nyatakan kedua-dua kelas yang hendak dibandingkan, termasuk tahun.','class',{classes});
    const period = scope(text, today, reading);
    if (!period && partialDate.test(text)) return ask('Tahun berapa untuk tarikh tersebut?','year',{classes});
    if (!period) return ask('Tarikh atau tempoh mana? Contohnya hari ini, esok atau 2 Disember 2026.','date',{classes});
    if (period.error) return {message:period.error};
    if (reading) return {search:{classes, all, ...period, list:/\b(?:siapa(?:kah)?|senarai(?:kan)?)\b/i.test(text), compare:compare.test(text)}};
    if (period.start !== period.end) return {message:'Rekod kehadiran memerlukan satu tarikh bagi setiap kelas.'};
    const selection = {...classes[0],date:period.start};
    const pupils = AttendanceDemo.roster(selection.year, selection.classId);
    const clauses = text.replace(classPattern,' ').split(/[;\n]|\.(?=\s|$)/);
    const edits = {};
    let everyone = false;
    for (const clause of clauses) {
        const clean = clause.replace(dateCue,' ').replace(/\b(?:dalam kelas|untuk kelas|pada|bagi kelas|kelas)\b/gi,' ').replace(/\s+/g,' ').trim();
        const group = clean.match(/\bsemua\s+(?:murid\s+)?hadir\b(?:\s+kecuali\s+(.+?))?[.!?]*$/i);
        let expression, status;
        if (group) {
            if (everyone) return {message:'Nyatakan satu arahan “semua hadir” bagi kelas ini.'};
            everyone = true;
            expression = group[1];
            status = absent;
        } else {
            const edit = clean.match(/^(?:(?:rekod(?:kan)?|catat(?:kan)?|betulkan|tandakan|ubah|tukar|kemas kini)\s+)?(?:status\s+)?(.+?)\s+(?:(?:kepada|sebagai)\s+)?((?:tidak|tak) hadir|hadir)[.!?]*$/i);
            if (!edit) continue;
            expression = edit[1];
            status = /^hadir$/i.test(edit[2]) ? hadir : absent;
        }
        if (!expression) continue;
        const match = matchPupils(expression, pupils);
        if (match.error) return {message:match.error + ' Hantar semula arahan dengan nama yang tepat.'};
        for (const id of match.ids) {
            if (edits[id] && edits[id] !== status) return {message:'Satu murid diberikan dua status. Hantar semula arahan dengan satu status bagi setiap murid.'};
            edits[id] = status;
        }
    }
    if (!everyone && !Object.keys(edits).length) return ask('Nyatakan status murid, atau sebut “semua hadir” jika seluruh kelas hadir.','status',{selection});
    return {write:{selection, pupils, edits, everyone}, draft:{text,task:'record',field:'status',selection,edits}};
}

export async function prepareAttendance({selection,pupils,edits,everyone}) {
    const repo = repository();
    const existing = await repo.load(selection);
    const statuses = Object.fromEntries(pupils.map(pupil=>[pupil.id, edits[pupil.id] || (everyone ? hadir : existing?.statuses[pupil.id] || '')]));
    if (existing && Object.keys(statuses).every(id=>statuses[id]===existing.statuses[id])) return {message:'Rekod kelas ini untuk tarikh tersebut sudah wujud dengan status yang sama.'};
    const missing = pupils.filter(pupil=>![hadir,absent].includes(statuses[pupil.id]));
    if (missing.length) return {message:'Status HADIR atau TIDAK HADIR masih diperlukan untuk: ' + missing.map(pupil=>pupil.name).join(', ') + '. Tambahkan status mereka, atau nyatakan “semua hadir kecuali …” jika itu yang dimaksudkan.', incomplete:true};
    const summary = AttendanceDemo.calculate(Object.values(statuses));
    const changes = existing && pupils.filter(pupil=>existing.statuses[pupil.id]!==statuses[pupil.id])
        .map(pupil=>pupil.name+': '+existing.statuses[pupil.id]+' → '+statuses[pupil.id]);
    const params = new URLSearchParams({tahun:selection.year,kelas:selection.classId,tarikh:selection.date});
    return {
        title:existing ? 'Rekod kelas ini sudah wujud. Sahkan untuk mengemas kini rekod.' : 'Sahkan rekod kehadiran murid rekaan.',
        fields:[
            ['Kelas',classLabel(selection)], ['Tarikh',format(selection.date)], ['Jumlah Murid',summary.total],
            ['Bilangan Hadir',summary.present], ['Bilangan Tidak Hadir',summary.absent],
            ['Peratus Kehadiran',summary.percentage+'%'],
            ['Senarai Murid Tidak Hadir',pupils.filter(pupil=>statuses[pupil.id]===absent).map(pupil=>pupil.name).join(', ') || 'Tiada'],
            ...(changes?.length?[['Perubahan',changes.join('\n')]]:[])
        ],
        save: async () => {
            await repo.save(selection,{version:1,...selection,statuses},existing);
            const changed = pupils.filter(pupil=>Object.hasOwn(edits,pupil.id));
            return {message:existing ? 'Rekod kehadiran demo dikemas kini.' : 'Rekod kehadiran demo disimpan.',
                references:{selection,student:changed.length===1?changed[0].name:null,studentId:changed.length===1?changed[0].id:null}};
        },
        href:'kehadiran.html?' + params, link:'Semak Kehadiran Murid'
    };
}

export async function attendanceAnswer(filter) {
    const classes = filter.all ? Array.from({length:6},(_,index)=>AttendanceDemo.classes.map(item=>({year:index+1,classId:item.id}))).flat() : filter.classes;
    const dates = [];
    const start = parse(filter.start), end = parse(filter.end);
    if (end - start >= 31 * day) return 'Pilih tempoh sehingga 31 hari bagi setiap semakan.';
    for (let time=start; time<=end; time+=day) dates.push(toIso(time));
    const repo = repository();
    const groups = await Promise.all(classes.map(async item=>{
        const records = (await Promise.all(dates.map(date=>repo.load({...item,date})))).filter(Boolean);
        const statuses = records.flatMap(record=>Object.values(record.statuses));
        const summary = AttendanceDemo.calculate(statuses);
        const absences = filter.list ? records.flatMap(record=>{
            const pupils = AttendanceDemo.roster(record.year,record.classId);
            return pupils.filter(pupil=>record.statuses[pupil.id]===absent).map(pupil=>format(record.date)+' — '+pupil.name);
        }) : [];
        return {label:classLabel(item),records,summary,absences};
    }));
    const headline = filter.start === filter.end ? format(filter.start) : format(filter.start)+' hingga '+format(filter.end);
    const report = [headline];
    const summaryLine = ({total,present,absent,late,excused,percentage}) =>
        total + ' catatan murid · ' + present + ' hadir · ' + absent + ' tidak hadir' +
        (late || excused ? ' · '+late+' lewat · '+excused+' bersebab (status modul asal)' : '') + ' · '+percentage+'% kehadiran';
    if (filter.all) {
        const submitted = groups.reduce((sum,group)=>sum+group.records.length,0);
        const combined = AttendanceDemo.calculate(groups.flatMap(group=>group.records.flatMap(record=>Object.values(record.statuses))));
        report.push('Seluruh sekolah: '+submitted+' rekod kelas dihantar.');
        if (submitted) report.push(summaryLine(combined));
        else report.push('Tiada rekod dihantar; peratus kehadiran tidak tersedia.');
        if (dates.length === 1) report.push((groups.length-submitted)+' kelas belum hantar rekod.');
        else report.push(groups.filter(group=>!group.records.length).length+' kelas tanpa rekod dalam tempoh ini.');
        if (!filter.list) return report.join('\n');
    }
    for (const group of groups) {
        report.push(group.label + ': ' + (group.records.length ? group.records.length + ' rekod kelas. ' + summaryLine(group.summary) : 'Belum hantar rekod bagi tempoh ini.'));
        if (filter.list && group.records.length) report.push(group.absences.length ? group.absences.join('\n') : 'Tiada murid berstatus TIDAK HADIR dalam rekod yang dihantar.');
    }
    if (filter.compare && groups.every(group=>group.records.length)) {
        const ranked = [...groups].sort((a,b)=>b.summary.percentage-a.summary.percentage);
        const spread = Math.round((ranked[0].summary.percentage-ranked.at(-1).summary.percentage)*10)/10;
        report.push(spread ? ranked[0].label+' mencatat peratus tertinggi. Beza tertinggi dan terendah: '+spread+' mata peratusan.' : 'Peratus kehadiran bagi rekod yang dihantar adalah sama.');
    }
    return report.join('\n');
}
