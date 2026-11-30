import { keywords, nearToken, normalizeQuestion } from './retrieval.js';
import { geographicalScore } from './school-context.js';

const months = 'Januari Februari Mac April Mei Jun Julai Ogos September Oktober November Disember'.split(' ');
const monthNumbers = new Map([...months, ...'January February March April May June July August September October November December'.split(' ')]
    .map((month, i) => [month.toLowerCase(), i % 12 + 1]));
const datePattern = new RegExp(
    '\\b(?:(\\d{4})-(\\d{2})-(\\d{2})|(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})|(\\d{1,2})\\s+(' +
    [...monthNumbers.keys()].join('|') + ')\\s+(\\d{4}))\\b', 'gi');
const dayMs = 86400000;
export function datesIn(text) {
    return [...text.matchAll(datePattern)].flatMap(match => {
        const [year, month, day] = match[1] ? match.slice(1, 4).map(Number) : match[4]
            ? [Number(match[6]), Number(match[5]), Number(match[4])]
            : [Number(match[9]), monthNumbers.get(match[8].toLowerCase()), Number(match[7])];
        const date = new Date(Date.UTC(year, month - 1, day));
        return date.getUTCMonth() === month - 1 && date.getUTCDate() === day && year >= 1900 && year <= 2100
            ? [{ date, text: match[0], index: match.index, label: `${day} ${months[month - 1]} ${year}` }] : [];
    });
}

export function intentFor(question) {
    if (/\bbulan\b/i.test(question) && !/\b(?:berapa|ke-)\s*bulan\b/i.test(question)) return 'month';
    if (/\b(?:beroperasi|operate|operated|ditubuhkan|established)\b/i.test(question) &&
        /\b(?:tahun|year|bila|when)\b/i.test(question)) return 'year';
    if (/\b(?:berapa (?:lama|hari)|tempoh|duration|how long|how many days)\b/i.test(question)) return 'duration';
    if (/\b(?:hari terakhir|tarikh akhir|tamat|sampai bila|hingga bila|end date|ends?|last day)\b/i.test(question)) return 'end';
    if (/\b(?:pukul|jam|waktu|what time|(?:at )?what hour|masa berapa)\b|^masa\b/i.test(question)) return 'time';
    if (/\b(?:lokasi|venue|where|(?:di|kat|dekat) mana|tempat)\b/i.test(question) &&
        !/\b(?:jenis|bandar|klasifikasi)\b/i.test(question)) return 'location';
    if (/\b(?:yuran|bayaran|fee|cost)\b/i.test(question)) return 'fee';
    if (/\b(?:siapa|who|peserta|attendees)\b/i.test(question)) return 'people';
    if (/\b(?:bawa|dokumen diperlukan|keperluan|required|bring)\b/i.test(question)) return 'requirements';
    if (/\b(?:bila|tarikh|when|date)\b/i.test(question) && /\b(?:mula|bermula|start|starts|begin|begins)\b/i.test(question)) return 'startDate';
    if (/\b(?:bila|tarikh|when|date)\b/i.test(question)) return 'date';
    return 'general';
}

export const isCurrentKnowledge = hit => !!(hit.confirmed_current || hit.supersedes);
export const historicalRequest = question => /\b(?:(?:19|20)\d{2}|dahulu|dulu|sebelum ini|pada masa lalu|historical|previously)\b/i.test(question);
const attribution = /^(?:(?:berdasarkan|menurut)\s+(?:rekod|dokumen|maklumat)(?:\s+yang tersedia)?\s*[,:]\s*|buku (?:panduan )?pengurusan sekolah\s+menyatakan(?: bahawa)?\s+)/i;

export function answerPacket(hit, before, fact, after = '') {
    if (!before && attribution.test(fact)) {
        fact = fact.replace(attribution, '');
        fact = fact.charAt(0).toUpperCase() + fact.slice(1);
    }
    const parts = [
        ...(before ? [{ text: before }] : []),
        { text: fact, bold: true },
        ...(after ? [{ text: after }] : [])
    ];
    return { content: parts.map(part => part.text).join(''), paragraphs: [parts],
        title: hit.title, reference: hit.reference, calendar: !!hit.calendar };
}

export function composeCalendar(hit, scope, intent) {
    if (hit.classification)
        return answerPacket(hit, `${scope.name} (${scope.shortName}) di ${scope.district}, ${scope.state} termasuk dalam `, `Kumpulan ${scope.group}`, '.');
    const label = hit.group === scope.group ? `Kumpulan ${hit.group} (${scope.state})` : `Kumpulan ${hit.group}`;
    const [first, last] = datesIn(hit.value);
    if (['location', 'fee', 'people', 'time', 'requirements'].includes(intent)) return null;
    if (hit.festival) {
        const groupDates = hit.value.split(/\s*\|\s*Tarikh perayaan:\s*/i);
        const local = hit.localScope
            ? groupDates[0].replace(/\s+\d{2}\.\d{2}\.\d{4}\s*\([^)]*\)\s+Negeri Sarawak sahaja$/i, '') : groupDates[0];
        if (intent === 'duration' || intent === 'end') return null;
        const readable = value => {
            const dates = datesIn(value);
            for (const date of dates.reverse()) value = value.slice(0, date.index) + date.label + value.slice(date.index + date.text.length);
            return value.trim();
        };
        const dates = readable(local).replace(/\)\s+(?=\d)/g, '), ');
        if (!hit.additional && groupDates[1])
            return answerPacket(hit, `Tarikh perayaan bagi ${label} ialah `, readable(groupDates[1]), '.');
        return /^Tiada tarikh/i.test(dates)
            ? answerPacket(hit, `Untuk ${label}, `, 'tiada cuti tambahan KPM', ` disenaraikan bagi ${hit.event.replace(/^Cuti tambahan KPM /i, '')}. Tarikh perayaan: ${readable(groupDates[1] || '')}.`)
            : answerPacket(hit, `${hit.event} bagi ${label}: `, dates, '.');
    }
    if (!first || (last && last.date < first.date)) return null;
    if (intent === 'duration') {
        if (!last) return null;
        return answerPacket(hit, `${hit.event} bagi ${label} berlangsung selama `,
            `${(last.date - first.date) / dayMs + 1} hari`, `, dari ${first.label} hingga ${last.label}.`);
    }
    if (intent === 'end') return last ? answerPacket(hit, `${hit.event} bagi ${label} berakhir pada `, last.label, '.') : null;
    if (hit.start) return answerPacket(hit, `Sesi persekolahan Penggal ${hit.term} bagi ${label} bermula pada `, first.label, '.');
    if (intent === 'startDate') return answerPacket(hit, `${hit.event} bagi ${label} bermula pada `, first.label, '.');
    return last ? answerPacket(hit, `${hit.event} bagi ${label} ialah `, `${first.label} hingga ${last.label}`, '.') : null;
}

const labels = {
    date: 'tarikh|date', time: 'masa|waktu|time', location: 'tempat|lokasi|venue',
    fee: 'yuran|bayaran|fee', people: 'peserta|jemputan|attendees|sasaran',
    requirements: 'keperluan|bawa|dokumen diperlukan|requirements'
};
const allLabels = Object.values(labels).join('|');
const timePattern = /(?:\b(?:(?:pukul|jam)\s+)?\d{1,2}[:.]\d{2}(?:\s*(?:pagi|petang|malam|tengah hari|a\.?m\.?|p\.?m\.?))?\b|\b(?:pukul|jam)\s+\d{1,2}(?:\s+(?:pagi|petang|malam|tengah hari))?\b)/i;
const money = /\b(?:RM\s*\d+(?:\.\d{2})?|percuma|free of charge)\b/i;
const textOnly = text => text.replace(/\s*\|\s*/g, ', ').replace(/\s+/g, ' ').trim();
const exactEvidence = (text, intent) => {
    if (intent === 'time') return timePattern.exec(text)?.[0];
    if (intent === 'fee') return money.exec(text)?.[0];
    if (intent === 'location') return text.match(/\b(?:bertempat di|di)\s+((?:Dewan|Bilik|Studio|Pusat|Makmal|Room|Hall)\s+[^.!?;,|]{1,65})/i)?.[1];
};

function clauses(text) {
    const labelBoundary = new RegExp('\\s+(?=(?:' + allLabels + ')\\s*:)', 'gi');
    return text.split(/\r?\n|(?<=[.!?])\s+(?=[\p{Lu}<])/u)
        .flatMap(line => line.replace(labelBoundary, '\n').split('\n')).map(line => line.trim()).filter(Boolean);
}

function tableValues(section, terms, intent, scope) {
    if (!labels[intent]) return [];
    let header = null;
    const results = [];
    for (const line of section.split(/\r?\n/)) {
        const cells = line.split('|').map(cell => cell.trim());
        if (cells.length < 2) continue;
        if (cells.some(cell => new RegExp('^(?:' + allLabels + ')$', 'i').test(cell))) {
            header = cells;
            continue;
        }
        if (!header || header.length !== cells.length) continue;
        const relevant = terms.filter(term => keywords(line).some(word => nearToken(term, word)));
        if (!terms.length || relevant.length < Math.min(2, terms.length)) continue;
        const column = header.findIndex(cell => new RegExp('^(?:' + labels[intent] + ')$', 'i').test(cell));
        const geography = geographicalScore(scope, '', line);
        if (column >= 0 && cells[column] && geography >= 0) results.push({
            value: `${header[column]}: ${cells[column]}`, geography
        });
    }
    const best = Math.max(...results.map(item => item.geography));
    const values = [...new Set(results.filter(item => item.geography === best).map(item => item.value))];
    return values.length === 1 ? values : [];
}

function factFor(hit, intent, terms, scope) {
    const table = tableValues(hit.section || '', terms, intent, scope);
    const topicScore = clause => {
        const words = keywords(clause);
        return terms.reduce((score,term)=>score + (words.includes(term) ? 2 : words.some(word=>nearToken(term,word)) ? 1 : 0),0);
    };
    const ordered = clauses(hit.content).sort((a,b)=>topicScore(b)-topicScore(a));
    const headingTerms = new Set(keywords(hit.title));
    for (const clause of table.length ? table : ordered) {
        const labeled = new RegExp('^(?:' + (labels[intent] || '(?!)') + ')\\s*:\\s*(.+)$', 'i').exec(clause.replace(/^\|\s*/, ''));
        const topicEvidence = terms.some(term => keywords(clause).some(word => nearToken(term, word)));
        if (!labeled && (!topicEvidence || clause.includes('|'))) continue;
        const value = labeled ? labeled[1].split('|')[0].trim() : clause;
        const dates = datesIn(value);
        if (intent === 'month') {
            const listed = /\bbulan\s+(.+?)(?:[.!?]|$)/i.exec(value)?.[1];
            const names = listed?.match(new RegExp('\\b(?:' + months.join('|') + ')\\b','gi'));
            if (names?.length) return names.length===2 && /\bhingga\b/i.test(listed)
                ? names.join(' hingga ') : names.join(', ').replace(/, ([^,]+)$/,' dan $1');
            continue;
        }
        if (intent === 'year') {
            const year = /\b(?:pada )?tahun\s+((?:19|20)\d{2})\b/i.exec(value)?.[1];
            if (year) return year;
            continue;
        }
        if (intent === 'date' || intent === 'startDate' || intent === 'end' || intent === 'duration') {
            const [first, last] = dates;
            const range = first && last && /^(?:\s*[-–—]\s*|\s+(?:hingga|sampai|to)\s+)$/i.test(value.slice(first.index + first.text.length,last.index)) &&
                last.date >= first.date;
            if (intent === 'duration' && range) return `${(last.date - first.date) / dayMs + 1} hari`;
            if (intent === 'end' && range) return last.label;
            if (intent === 'startDate' && first && (dates.length === 1 || range)) return first.label;
            if (intent === 'date' && first && (dates.length === 1 || range)) return range ? `${first.label} hingga ${last.label}` : first.label;
            continue;
        }
        if (intent === 'time' && dates.length && !labeled && !/\b(?:pukul|jam)\b/i.test(value)) continue;
        const evidence = exactEvidence(value, intent);
        if (evidence) return textOnly(evidence);
        if (intent === 'people' && topicScore(clause) >= Math.min(4,terms.length*2) && clause.length <= 180 &&
            (/\b(?:menunggu ketibaan|belum ada pelantikan)\b/i.test(clause) ||
            /\bmantan\b.+\bialah\s+[\p{L}]/iu.test(clause)))
            return textOnly(clause.replace(/[.!?]+$/, ''));
        if (intent === 'people' && topicScore(clause) >= Math.min(4,terms.length*2) &&
            /\bmenyenaraikan\s+[\p{L}][\p{L} .'/()-]{3,90}\s+sebagai\s+[\p{L}]/iu.test(clause) && clause.length <= 210)
            return textOnly(clause.replace(/[.!?]+$/, ''));
        if (labeled && ['location', 'people', 'requirements'].includes(intent) && value.length <= 130) return textOnly(value);
        if ((intent === 'general' || (intent === 'people' && /\b(?:ialah|adalah)\b/i.test(clause) && /\b(?:bekalan|pembekal)\b/i.test(clause))) &&
            topicEvidence && topicScore(clause) + terms.filter(term => headingTerms.has(term) && !keywords(clause).includes(term)).length * 2 >= Math.min(4,terms.length*2) &&
            !clause.includes('|') && clause.length >= 22 && clause.length <= 180 &&
            /[.!?]$/.test(clause) && !/^\s*<(?:script|style)\b/i.test(clause)) {
            let sentence = clause;
            for (const date of dates.reverse()) sentence = sentence.slice(0,date.index) + date.label + sentence.slice(date.index + date.text.length);
            return sentence.replace(/[.!?]+$/, '');
        }
    }
}

export function composeAnswer(hit, question, intent, scope) {
    const terms = keywords(normalizeQuestion(question));
    const fact = factFor(hit, intent, terms, scope);
    if (!fact) return null;
    const datedRole = /^(?:.+?\b)((?:19|20)\d{2})\s+menyenaraikan\s+(.+?)\s+sebagai\s+(.+)$/i.exec(fact);
    if (datedRole && isCurrentKnowledge(hit) && !historicalRequest(question))
        return answerPacket(hit, datedRole[3] + ' ialah ', datedRole[2], '.');
    if (datedRole) return answerPacket(hit,`Pada tahun ${datedRole[1]}, `,datedRole[2],` ialah ${datedRole[3]}.`);
    if (intent === 'general' || (intent === 'people' && /\b(?:ialah|adalah|menyenaraikan|menunggu ketibaan|belum ada pelantikan)\b/i.test(fact))) return answerPacket(hit, '', fact, '.');
    const heading = { date: 'Tarikh', startDate:'Tarikh mula', end: 'Tarikh akhir', duration: 'Tempoh', time: 'Masa', location: 'Tempat',
        fee: 'Bayaran', people: 'Peserta', requirements: 'Keperluan', month:'Bulan', year:'Tahun' }[intent];
    return answerPacket(hit, `${heading}: `, fact, '.');
}
