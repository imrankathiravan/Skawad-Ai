import { dateRange, expandDateWords, partialDate } from './interpret.js';
import { malaysiaToday, parse, toIso, day, displayDate } from './presence-store.js';
import { referenceWords } from './conversation-context.js';

const months='januari februari mac april mei jun julai ogos september oktober november disember'.split(' ');
const namedMonth=new RegExp('\\b('+months.join('|')+') (\\d{4})\\b','i');
const scopeHint=/\b(?:hari ini|esok|lusa|minggu|bulan)\b/i;
const startQuery=/^(?:apakah|apa|ada(?:kah)?|semak|senarai(?:kan)?|tunjuk(?:kan)?|lihat|bila(?:kah)?|program|takwim|kalendar)\b/i;
const genericHoliday=/^(?:bila(?:kah)?|tarikh|semak|apakah)\s+(?:tarikh\s+)?cuti sekolah(?:\s+(?:bermula|mula|seterusnya|tahun\s+\d{4}|\d{4}))*[?.!\s]*$/i;

export function isSchoolCalendarQuery(text) {
    return startQuery.test(text) && (/\b(?:takwim|kalendar) sekolah\b/i.test(text) ||
        /\b(?:program|aktiviti|acara) sekolah\b/i.test(text) ||
        /\b(?:program|aktiviti|acara)\s+(?:pada\s+)?(?:hari ini|esok|lusa|minggu|bulan)\b/i.test(text));
}

function period(text,today) {
    const literal=dateRange(text,today,true);
    if (literal && !literal.error) return literal;
    if (literal?.error) return literal;
    const week=/\bminggu (ini|depan|hadapan|lepas|lalu)\b/i.exec(text)?.[1].toLowerCase();
    const month=/\bbulan (ini|depan|hadapan|lepas|lalu)\b/i.exec(text)?.[1].toLowerCase();
    const named=namedMonth.exec(text);
    const time=parse(today);
    const offset=value=>value==='ini'?0:['depan','hadapan'].includes(value)?1:-1;
    if (week && !month) {
        const monday=time-((new Date(time).getUTCDay()+6)%7)*day+offset(week)*7*day;
        return {start:toIso(monday),end:toIso(monday+6*day)};
    }
    if ((month || named) && !week) {
        const local=new Date(time);
        const year=named?Number(named[2]):local.getUTCFullYear();
        if (year<1000 || year>9998) return null;
        const index=named?months.indexOf(named[1].toLowerCase()):local.getUTCMonth()+offset(month);
        return {start:toIso(Date.UTC(year,index,1)),end:toIso(Date.UTC(year,index+1,1)-day)};
    }
    return null;
}

export function publishedCalendar(documents, legacy) {
    // Only the reviewed public export is passed here. An explicit empty list can
    // represent a reviewed replacement without any entries and suppress older rows.
    const sources=documents.filter(doc=>doc.category==='Takwim Sekolah' && Array.isArray(doc.calendarEvents));
    const superseded=new Set(sources.map(doc=>doc.supersedes).filter(Boolean));
    const active=sources.filter(doc=>!superseded.has(doc.id));
    if (!sources.length) return {events:legacy,hasDocument:false};
    const events=active.flatMap(doc=>doc.calendarEvents.flatMap(row=>{
        if (!row || typeof row.title!=='string' || !row.title.trim() ||
            !Number.isFinite(parse(row.start)) || !Number.isFinite(parse(row.end || row.start)) ||
            (row.end && row.end<row.start) || (row.group && row.group!=='B')) return [];
        return [{title:row.title,start:row.start,end:row.end||row.start}];
    }));
    return {events,hasDocument:active.length>0};
}

const dateLabel = value => displayDate.format(parse(value));
export const calendarDateLabel = ({start,end}) => dateLabel(start)+(end!==start?' hingga '+dateLabel(end):'');
export const missingCalendarDocument = 'Dokumen Takwim Sekolah rasmi belum diterbitkan dalam pratonton ini. Maklumat yang belum disahkan tidak tersedia.';

export function calendarKnowledge(text, prior, library, today=malaysiaToday()) {
    text=expandDateWords(text);
    if (genericHoliday.test(text)) return {matches:[],clarification:'Cuti sekolah Kumpulan B yang mana? Nyatakan jenis cuti dan tahun untuk semakan.'};
    const read=isSchoolCalendarQuery(text);
    const held=prior?.calendarQuery;
    const bareYear=/^(?:tahun\s+)?(\d{4})[.!]?$/i.exec(text);
    const continued=held && (referenceWords.test(text) && /\btarikh\b/i.test(text) ||
        /^(?:\d{1,4}\b|hari ini\b|esok\b|lusa\b|minggu\b|bulan\b)/i.test(text));
    if (!read && !continued) return null;
    const context={question:text,documentId:'published-calendar',calendarQuery:true};
    if (held && prior.partial && bareYear) text=prior.partial+' '+bareYear[1];
    let dates=period(text,today);
    if (dates?.error) return {matches:[],clarification:dates.error,context};
    const partial=partialDate.exec(text)?.[1];
    if (!dates && partial && !scopeHint.test(text)) {
        const knownYear=held && prior.period?.start.slice(0,4);
        if (knownYear) dates=period(partial+' '+knownYear,today);
        else return {matches:[],clarification:'Tahun berapa untuk '+partial+'?',context:{...context,partial}};
    }
    if (!dates && held && referenceWords.test(text)) dates=prior.period;
    if (!dates && (scopeHint.test(text) || /\btarikh tersebut\b/i.test(text))) {
        return {matches:[],clarification:'Nyatakan tarikh atau tempoh untuk semakan Takwim Sekolah.',context};
    }
    const matches=library.events.filter(row=>!dates || row.start<=dates.end && row.end>=dates.start)
        .sort((a,b)=>a.start.localeCompare(b.start));
    const content=[dates?calendarDateLabel(dates):'Takwim Sekolah',
        matches.length ? matches.map(row=>row.title+' · '+calendarDateLabel(row)).join('\n') :
            'Tiada maklumat acara yang disahkan untuk semakan ini.',
        library.hasDocument ? '' : missingCalendarDocument].filter(Boolean).join('\n\n');
    return {matches:[{content}],context:{...context,period:dates}};
}
