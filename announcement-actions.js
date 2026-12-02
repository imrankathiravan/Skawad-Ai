import { dateRange, expandDateWords } from './interpret.js';
import { parse, displayDate } from './presence-store.js';
import { referenceWords } from './conversation-context.js';

const creation = /^(?:tolong\s+|sila\s+|boleh\s+(?:tolong\s+)?)?(?:(?:buat(?:kan)?|sediakan|karang|tulis|cipta|terbitkan|umumkan)\s+(?:satu\s+)?pengumuman\b|(?:maklumkan|ingatkan|sampaikan)\b)/i;
const routineCreate = /^(?:(?:tolong|sila|boleh(?: tolong)?)\s+)*(?:jadualkan|atur(?:kan)?|masukkan|adakan|buat(?:kan)?|sediakan|cipta|terbitkan|tulis|karang|catat(?:kan)?|rekod(?:kan)?|hantar(?:kan)?|tambah(?:kan)?)\s+(?:(?:satu|sebuah)\s+)?(?=(?:mesyuarat|perjumpaan|peringatan|makluman|notis|arahan)\b)/i;
const routineSubject = /\b(?:mesyuarat|perjumpaan|peringatan|makluman|notis|arahan|pengumuman)\b/i;
const edition = /^(?:(?:tolong|sila)\s+)*(?:tukar|ubah|pinda|betul(?:kan)?|kemas kini|alih(?:kan)?|jadualkan semula|anjak(?:kan)?|tunda(?:kan)?)\s+(.*?)\s*\b(?:kepada|menjadi|ke)\s+(.+)$/is;
export const unfinishedAnnouncementEdit = /^(?:(?:tolong|sila)\s+)*(?:tukar|ubah|pinda|betul(?:kan)?|kemas kini|alih(?:kan)?)\s+(tarikh|masa|tempat|lokasi)\b[^?.!]*[.!]?$/i;
const dateTokens = '(?:\\d{1,2}\\s+(?:januari|februari|mac|april|mei|jun|julai|ogos|september|oktober|november|disember|jan|feb|mar|apr|jul|ogo|sept|sep|okt|nov|dis)(?:\\.?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|(?:hari\\s+)?(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad)|hari ini|esok|lusa)';
const timeTokens = '(?:(?:pukul|jam)\\s+)?(?:\\d{1,2}(?:[.:]\\d{2})?\\s*(?:tengah hari|pagi|petang|malam)|(?:[01]\\d|2[0-3]):[0-5]\\d)';
const question = /^(?:apakah|apa|ada|berapa(?:kah)?|tunjuk(?:kan)?|senarai(?:kan)?|cari|lihat|semak|baca)\b/i;
const blockedInfo = /\b(?:kata laluan|kad pengenalan|nombor telefon peribadi|rekod peribadi|tarikh lahir|alamat rumah)\b/i;
const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ms-MY').trim().replace(/\s+/g,' ');
const canonical = value => (normalize(value).match(/[\p{L}\p{N}]+/gu) || []).join(' ');
const formatDate = iso => displayDate.format(parse(iso));
const dateFormat = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'});
const stamp = new Intl.DateTimeFormat('ms-MY',{timeZone:'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'});

export function announcementIntent(text) {
    if (creation.test(text) || routineCreate.test(text)) return 'create';
    if (edition.test(text) && routineSubject.test(text.match(edition)[1])) return 'update';
    if (unfinishedAnnouncementEdit.test(text) && routineSubject.test(text)) return 'update';
    if (/\bpengumuman\b/i.test(text) && (question.test(text) || /^pengumuman\s+(?:terkini|baharu|belum dibaca)\b/i.test(text))) return 'query';
    return null;
}

function sentence(text) {
    const value = text.trim();
    return value.slice(0,1).toLocaleUpperCase('ms-MY') + value.slice(1) + (/[.!?]$/.test(value) ? '' : '.');
}

export function prepareDraft(text, now = new Date()) {
    const command = text.match(creation) || text.match(routineCreate);
    const body = (command ? text.slice(command[0].length) : text).trim().replace(/^[:;,–-]\s*/, '');
    const statement = body.match(/^(?:(?:peringatan\s+)?(?:kepada|untuk)\s+(.+?)\s+)?(?:bahawa|bahawasanya)\s+(.+)$/is);
    const supplied = (statement ? statement[2] : body).trim();
    if (!supplied || /^(?:bahawa\s*)?[.!?]*$/i.test(supplied) ||
        /^(?:pukul\s+\d|(?:hari ini|esok|lusa|hari \p{L}+)[.!?]*$)/iu.test(supplied) ||
        /^(?:(?:sebuah|satu)\s+)?(?:peringatan|makluman|notis)?\s*(?:(?:kepada|untuk)\s+(?:semua\s+)?(?:guru|murid|staf|warga sekolah|ibu bapa))?[.!?]*$/i.test(supplied)) {
        return {message:'Apakah maklumat atau peringatan yang perlu diumumkan? Nyatakan isi pengumuman.'};
    }
    if (blockedInfo.test(supplied)) return {message:'Gunakan maklumat rekaan yang sesuai untuk pengumuman umum.'};
    if (/\b(?:hari ini|esok|lusa|isnin|selasa|rabu|khamis|jumaat|sabtu|ahad)\s+atau\b|\bpukul\s+\d+(?:[.:]\d+)?\s+atau\b|\bpukul\s+\d+(?:[.:]\d+)?(?=\s+(?:di|pada)\b|[.!?]?$)(?!\s*(?:pagi|petang|tengah hari|malam))/i.test(supplied)) {
        return {message:'Hantar semula isi pengumuman lengkap dengan satu tarikh atau masa yang tepat, termasuk pagi atau petang jika perlu.'};
    }
    const today = dateFormat.format(now);
    const anchored = supplied.replace(/\b(?:hari ini|esok|lusa)\b/gi, day=>formatDate(dateRange(day,today).start));
    const topic = supplied
        .replace(/^(?:dimaklumkan\s+bahawa\s+|peringatan\s+(?:tentang\s+)?|semua\s+guru\s+(?:perlu|hendaklah|diminta)\s+(?:menghadiri\s+)?)\s*/i,'')
        .split(/\s+(?:perlu|hendaklah|diminta|ditangguhkan|dibatalkan|pada|esok|lusa|hari ini|pukul|di)\b|[.!?;]/i)[0].trim();
    const words = topic.split(/\s+/).slice(0,9).join(' ');
    const title = words ? words.slice(0,1).toLocaleUpperCase('ms-MY') + words.slice(1) : 'Makluman sekolah';
    const audience = statement?.[1];
    return {draft:{title, message:(audience ? sentence('Makluman kepada ' + audience) + '\n\n' : '') + sentence(anchored)}};
}

const tidy = text => text.trim().replace(/[.!?]+$/,'');
function detailRevision(text, draft) {
    const match=text.match(edition);
    if (!match) return null;
    const[,subject,value]=match;
    const requested=tidy(expandDateWords(value));
    const clean=requested.replace(/^(?:tarikh|masa|lokasi|tempat)\s*[:=]\s*/i,'').replace(/^di\s+/i,'');
    const datePattern=new RegExp('^'+dateTokens+'$','i');
    const timePattern=new RegExp('^'+timeTokens+'$','i');
    const field=subject.match(/^(tarikh|masa|tempat|lokasi)\b/i)?.[1].toLowerCase();
    const type=field==='lokasi'?'tempat':field || (datePattern.test(clean)?'tarikh':timePattern.test(clean)?'masa':/^di\s+/i.test(requested)?'tempat':null);
    if (!type || !clean || (type==='tarikh'&&!datePattern.test(clean)) || (type==='masa'&&!timePattern.test(clean))) return null;
    const source=draft.message;
    const dates=new RegExp('\\b'+dateTokens+'\\b','gi');
    const times=new RegExp('\\b'+timeTokens+'\\b','gi');
    const places=/(?:^|[\s,])(?:tempat\s*:\s*|(?:bertempat\s+)?di\s+)([^.!?\n,;]+?)(?=\s+(?:pada|pukul|jam)\b|[.!?\n,;]|$)/gi;
    const matches=[...source.matchAll(type==='tarikh'?dates:type==='masa'?times:places)];
    if (matches.length!==1) return null;
    const existing=matches[0];
    let changed=clean;
    if (type==='tarikh') {
        const oldYear=existing[0].match(/\b\d{4}\b/)?.[0];
        if (oldYear && /^\d{1,2}\s+\p{L}+$/u.test(changed)) changed+=' '+oldYear;
        const parsed=dateRange(changed,dateFormat.format(new Date()));
        if (parsed?.error) return null;
        if (parsed) changed=formatDate(parsed.start);
    }
    if (type==='masa' && /\b(?:pukul|jam)\b/i.test(existing[0]) && !/^(?:pukul|jam)\b/i.test(changed)) changed='pukul '+changed;
    const oldValue=type==='tempat'?existing[1]:existing[0];
    const start=existing.index+existing[0].lastIndexOf(oldValue);
    return {...draft,message:source.slice(0,start)+changed+source.slice(start+oldValue.length)};
}

export function reviseDraft(text, draft) {
    const change = text.match(/^(?:tukar|ubah|betul(?:kan)?|kemas kini|ganti)\s+(tajuk|maklumat|isi|kandungan)\s*(?:kepada\s+|menjadi\s+|:\s*)(.+)$/is);
    if (change) return {...draft,[change[1].toLowerCase()==='tajuk'?'title':'message']:change[2].trim()};
    const append = text.match(/^tambah(?:kan)?\s+(?:maklumat\s+)?(?::\s*)?(.+)$/is);
    if (append) return {...draft,message:draft.message.trim()+'\n\n'+sentence(append[1])};
    const replace = text.match(/^(?:tukar|ganti|ubah)\s+["“](.+?)["”]\s+(?:kepada|dengan)\s+["“](.+?)["”][.!]?$/is);
    if (replace && draft.message.split(replace[1]).length===2) return {...draft,message:draft.message.replace(replace[1],()=>replace[2])};
    return detailRevision(text,draft);
}

const groups = () => announcementNotifications.groups(announcementNotifications.published(schoolData.announcements));
const searchWords = /\b(?:mengenai|berkaitan(?:\s+dengan)?|tentang|berhubung(?:\s+dengan)?)\s+(.+?)[?.!]*$/iu;

export function retrieveAnnouncements(text, now = new Date(), id = null) {
    const unread = announcementNotifications.read();
    const date = dateFormat.format(now);
    const todayOnly = /\bhari ini\b/i.test(text);
    const unreadOnly = /\bbelum dibaca\b/i.test(text);
    const phrase = text.match(searchWords)?.[1].replace(/\s+hari ini$/i,'');
    const terms = phrase ? canonical(phrase).split(' ').filter(Boolean) : [];
    const matching = groups().filter(group =>
        (!id || group.id===id) &&
        (!unreadOnly || !unread.has(group.id)) &&
        (!todayOnly || group.records.some(record=>record.publishedAt && dateFormat.format(new Date(record.publishedAt)) === date)) &&
        terms.every(term=>group.records.some(record=>canonical(record.title+' '+record.message).split(' ').includes(term))));
    if (/^berapa(?:kah)?\b/i.test(text)) return {message:matching.length+' pengumuman'+(unreadOnly?' belum dibaca':'')+(todayOnly?' hari ini':'')+'.'};
    if (!matching.length) return {message:todayOnly ? 'Tiada pengumuman dengan masa penerbitan yang direkodkan untuk hari ini.' : 'Tiada pengumuman sepadan dalam suapan.'};
    return {message:matching.slice(0,3).map(group=>group.records.map(({title,message,publishedAt})=>
        title+(publishedAt?' · '+stamp.format(new Date(publishedAt)):'')+'\n'+message).join('\n\n')).join('\n\n'),
        id:matching.length===1?matching[0].id:null};
}

export function matchAnnouncementEdit(text, id, exactId = false) {
    const [,raw]=text.match(edition) || [];
    if (raw===undefined) return [];
    const target=canonical(raw.replace(/^(?:tarikh|masa|tempat|lokasi|tajuk|maklumat)\s*/i,'').replace(referenceWords,'').replace(/^pengumuman\s*/i,''));
    const records=groups().flatMap(group=>group.records.filter(row=>row.localDemo).map(row=>({...row,groupId:group.id})));
    if (exactId) return records.filter(row=>row.groupId===id);
    const generic=!target || /^(?:mesyuarat|perjumpaan|makluman|notis|peringatan|program)$/.test(target);
    if (referenceWords.test(raw) || !target) {
        const active=records.find(row=>row.groupId===id);
        if (active && (generic || canonical(active.title).includes(target))) return [active];
        if (!target || generic) return [];
    }
    const exact=records.filter(row=>canonical(row.title)===target);
    return exact.length ? exact : records.filter(row=>canonical(row.title).includes(target));
}

export async function publishAnnouncement(draft, authorise, original = null) {
    if (!await authorise()) throw Error('Penerbitan demo ini hanya tersedia dalam pratonton setempat.');
    const title = draft.title.trim();
    const message = draft.message.trim();
    if (!title || !message || title.length>120 || message.length>2000) throw Error('Isikan tajuk (maksimum 120 aksara) dan maklumat (maksimum 2,000 aksara).');
    if (blockedInfo.test(title+' '+message)) throw Error('Gunakan maklumat rekaan yang sesuai untuk pengumuman umum.');
    return navigator.locks.request('skawad-publish-announcement', async ()=>{
        if (original && original.title===title && original.message===message) return {message:'Tiada perubahan pada pengumuman.'};
        if (groups().some(group=>group.records.some(record=>record.id!==original?.id && canonical(record.message)===canonical(message)))) {
            return {message:'Pengumuman yang sama sudah diterbitkan.', duplicate:true};
        }
        const now = new Date();
        if (original) {
            const row=announcementNotifications.revise(original,{title,message,date:dateFormat.format(now),publishedAt:now.toISOString()});
            return {message:'Pengumuman demo dikemas kini.',id:JSON.stringify(['local',row.id,row.revision])};
        }
        const id=crypto.randomUUID();
        await announcementNotifications.publish({id,title,message,date:dateFormat.format(now),publishedAt:now.toISOString()});
        return {message:'Pengumuman demo diterbitkan.',id:JSON.stringify(['local',id])};
    });
}
