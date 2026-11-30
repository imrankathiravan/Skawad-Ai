import { answerPacket, isCurrentKnowledge } from './composition.js';
import { keywords, normalizeQuestion } from './retrieval.js';
import { geographicalScore } from './school-context.js';

const normalize = value => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const countPrompt = /\b(?:berapa|brp|jumlah|bilangan|kira|how many|count)\b/i;
const listPrompt = /\b(?:senarai|nama|siapa|list|who)\b/i;
const comparePrompt = /\b(?:banding(?:kan)?|beza|lebih ramai|compare|difference|versus|vs)\b/i;
const history = /\b(?:dahulu|dulu|sebelum ini|historical)\b/i;
const metadata = /^(Entiti|Skop|Liputan|Tahun rekod)\s*:\s*(.+)$/i;
const schoolWide = (label,scope) => /^(?:seluruh sekolah|sekolah|school|whole school)$/i.test(label) ||
    [scope.name,scope.shortName].filter(Boolean).some(name=>normalize(name)===normalize(label));
const matchValue = (phrase,value) => (' '+phrase+' ').includes(' '+value+' ');
const formatted = value => new Intl.NumberFormat('ms-MY').format(value);

function parseSection(section,doc) {
    const settings = new Map();
    let fields;
    const rows = [];
    for (const line of section.text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const setting = metadata.exec(trimmed);
        if (setting && !fields) { settings.set(normalize(setting[1]),setting[2]); continue; }
        const cells = trimmed.split('|').map(cell=>cell.trim());
        if (!fields && cells.length >= 2 && /^nama(?:\b|$)/i.test(cells[0])) {
            fields = cells;
            continue;
        }
        if (!fields || cells.length !== fields.length || cells.some(cell=>!cell || /^(?:-|n\/a|tbd|belum disahkan|\?)$/i.test(cell)))
            return null;
        rows.push(cells);
    }
    const entity = settings.get('entiti'), scope = settings.get('skop'), year = settings.get('tahun rekod');
    if (!entity || !scope || !/^(?:19|20)\d{2}$/.test(year) || !fields || !rows.length) return null;
    return {...doc,reference:section.reference,entity,scope,year,complete:normalize(settings.get('liputan')||'')==='lengkap',
        fields,rows};
}

function entityMatches(dataset, question) {
    const subject = keywords(dataset.entity);
    const terms = new Set(keywords(question));
    return subject.length && subject.every(term=>terms.has(term));
}

function filtersFor(dataset, question) {
    const phrase=normalizeQuestion(question);
    return dataset.fields.slice(1).map((field,offset)=>{
        const column=offset+1;
        const values=[...new Set(dataset.rows.map(row=>row[column]))];
        return {field,column,values,selected:values.filter(value=>matchValue(phrase,normalizeQuestion(value)))};
    });
}

function distinct(rows) {
    return [...new Map(rows.map(row=>[normalize(row[0]), row[0]])).values()];
}

export function recordAnswer(question,previous,scope,documents) {
    const normalized=normalizeQuestion(question);
    const staffing = /\bguru\b/.test(normalized) && /\b(?:sesi|pagi|petang)\b/.test(normalized) &&
        !/\b(?:bertugas|rumah sukan|kelas|penyelaras|penolong)\b/.test(normalized);
    const data = documents.flatMap(doc=>JSON.parse(doc.approved).map(section=>parseSection(section,doc))).filter(Boolean);
    const shortFollowup = previous && (
        /^(?:dan )?(?:sesi )?(?:pagi|petang)(?: pula)?$/i.test(normalized) ||
        /^(?:dan )?(?:nama|senarai|berapa|jumlah)(?: mereka| pula)?$/i.test(normalized) ||
        data.some(item=>item.id===previous.documentId && filtersFor(item,question)
            .some(filter=>filter.selected.some(value=>matchValue(normalized,normalizeQuestion(value))))) && keywords(normalized).length <= 2
    );
    const topic = shortFollowup ? previous.question : question;
    const schoolStaffing = staffing || !!(shortFollowup && /\bguru\b.*\b(?:sesi|pagi|petang)\b/i.test(normalizeQuestion(topic)));
    if (/\b(?:bertugas|guru kelas|rumah sukan|guru besar|mantan|penolong kanan)\b/i.test(normalizeQuestion(topic))) return null;
    const staffSubject = /\bguru\b/.test(normalizeQuestion(topic));
    const operation = comparePrompt.test(question) ? 'compare' : countPrompt.test(question) ? 'count' :
        listPrompt.test(question) ? 'list' : shortFollowup && listPrompt.test(topic) ? 'list' : 'count';
    if (!staffing && !shortFollowup && ![countPrompt,listPrompt,comparePrompt].some(pattern=>pattern.test(question))) return null;
    const year=/\b(?:19|20)\d{2}\b/.exec(question)?.[0] || /\b(?:19|20)\d{2}\b/.exec(topic)?.[0];
    const candidates=data.filter(item=>entityMatches(item,topic) && geographicalScore(scope,item.title,item.scope)>=0 &&
        (!year || item.year===year) && (!history.test(topic)||year) &&
        (!staffSubject || schoolWide(item.scope,scope)))
        .sort((a,b)=>(year ? 0 : Number(isCurrentKnowledge(b))-Number(isCurrentKnowledge(a))) ||
            b.year.localeCompare(a.year)||String(b.published).localeCompare(String(a.published)));
    if (!candidates.length && !schoolStaffing) return null;
    const dataset = candidates.find(item=>item.complete);
    if (!dataset || candidates[0]!==dataset) return {incomplete:true,topic,staffing:schoolStaffing,year,operation};
    let filters=filtersFor(dataset,question);
    if (shortFollowup && filters.every(filter=>!filter.selected.length)) filters=filtersFor(dataset,topic);
    const session = filters.find(filter=>/^sesi$/i.test(filter.field));
    const requestedSession = /\bsesi\s+([a-z]+)\b/i.exec(normalized)?.[1];
    if (schoolStaffing &&
        (!session || ((/\bpagi\b|\bpetang\b/.test(normalized) ||
            (requestedSession && !/^(?:berapa|apa|mana|yang|itu|ni|sekolah|dan)$/.test(requestedSession))) && !session.selected.length)))
        return {incomplete:true,topic,staffing:true,year,operation};
    const supported = new Set(keywords([dataset.entity,dataset.scope,...dataset.fields,
        ...filters.flatMap(filter=>filter.values)].join(' ')));
    const qualifiers = /^(?:\d+|sesi|semua|senarai|list|setiap|ikut|banding|bandingkan|compare|beza|lebih|ramai|who|how|count|antara|mereka|pula|kami|keseluruhan|semasa|kini|jumlah|kira|rekod|tahun)$/i;
    if (!shortFollowup && keywords(question).some(term=>!supported.has(term) && !qualifiers.test(term)))
        return schoolStaffing ? {incomplete:true,topic,staffing:true,year,operation} : null;
    const selected=filters.filter(filter=>filter.selected.length);
    const records=dataset.rows.filter(row=>selected.every(filter=>filter.selected.includes(row[filter.column])));
    const context={question:topic,documentId:dataset.id};
    const match = (before,fact,after='')=>({ ...answerPacket(dataset,before,fact,after),context });
    const suffix=' ('+dataset.scope+(year || !isCurrentKnowledge(dataset) ? ', '+dataset.year : '')+')';
    const dimension=selected.find(filter=>filter.selected.length>1) ||
        (operation==='compare' ? filters.find(filter=>filter.values.length>1) : null) ||
        (schoolStaffing && !session.selected.length ? session : null);
    if (dimension) {
        const values=dimension.selected.length>1 ? dimension.selected : dimension.values;
        const groups=values.slice(0,12).map(value=>({value,names:distinct(records.filter(row=>row[dimension.column]===value))}));
        const remainder=values.length>12 ? ' Dipaparkan 12 daripada '+formatted(values.length)+' kategori.' : '';
        if (operation==='list') {
            const results=groups.map(({value,names})=>value+': '+(names.slice(0,25).join(', ') || 'tiada rekod')+
                (names.length>25 ? ' (25 daripada '+formatted(names.length)+')' : ''));
            return {matches:[match('Senarai '+dataset.entity.toLowerCase()+' mengikut '+dimension.field.toLowerCase()+suffix+': ',results.join('; '),'.'+remainder)]};
        }
        const counts=groups.map(({value,names})=>value+': '+formatted(names.length));
        const difference=operation==='compare' && groups.length===2 ? ' Perbezaan: '+formatted(Math.abs(groups[0].names.length-groups[1].names.length))+'.' : '';
        const overlapping = groups.reduce((total,g)=>total+g.names.length,0)>new Set(groups.flatMap(g=>g.names.map(normalize))).size;
        return {matches:[match('Bilangan '+dataset.entity.toLowerCase()+' mengikut '+dimension.field.toLowerCase()+suffix+': ',counts.join('; '),
            '.'+difference+(overlapping?' Individu yang sama boleh dikira dalam kedua-dua kategori.':'')+remainder)]};
    }
    const names=distinct(records);
    const facet=selected.map(filter=>filter.field.toLowerCase()+' '+filter.selected.join(' dan ')).join(', ');
    const subject=dataset.entity.toLowerCase()+(facet?' '+facet:'')+suffix;
    if (operation==='list' && names.length) return {matches:[match('Senarai '+subject+': ',names.slice(0,25).join(', '),
        names.length>25 ? '. Dipaparkan 25 daripada '+formatted(names.length)+' rekod.' : '.')]};
    return {matches:[match('Bilangan '+subject+' ialah ',formatted(names.length),'.')]};
}
