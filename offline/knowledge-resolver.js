import { followUp, keywords, nearToken, normalizeQuestion } from './retrieval.js';
import { documentMatchesGroup, geographicalScore, schoolScope } from './school-context.js';
import { composeAnswer, composeCalendar, historicalRequest, intentFor, isCurrentKnowledge } from './composition.js';
import { composeSchedule, periodOnly, schedulePeriod, scheduleRows, scheduleTopic } from './schedule.js';
import { recordAnswer } from './record-queries.js';
import { schoolFactAnswer } from './school-facts.js';

const unsafe = /\b(?:kehadiran|attendance|rekod murid|student records?|student id|id murid|senarai (?:nama )?murid|pupil roster|no kad pengenalan|tarikh lahir|date of birth|confidential|sulit|rahsia|diagnosis|medical records?)\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu;
const numericIdentifier = /(?:\d[ .()\-]*){8,}/u;
const dottedDate = /(?<![\d.])(?:0[1-9]|[12]\d|3[01])\.(?:0[1-9]|1[0-2])\.(?:19|20)\d{2}(?![\d.])/g;
export const containsPrivateMaterial = text => unsafe.test(text) || numericIdentifier.test(text.replace(dottedDate, '|')) ||
    ['மாணவர் பட்டியல்', 'வருகைப் பதிவு', 'மாணவர் எண்'].some(term => text.includes(term));
const detailChecks = [
    [/\b(?:bila|tarikh|when|date)\b|எப்போது|தேதி/iu,
        /\b\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s+(?:januari|februari|mac|april|mei|jun|julai|ogos|september|oktober|november|disember|january|february|march|may|june|july|august|october|december)\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/iu],
    [/\b(?:di mana|lokasi|where|venue)\b|எங்கே|இடம்/iu,
        /\b(?:lokasi|bertempat|bilik|dewan|studio|pusat|venue|room|hall)\b|அறை|மண்டபம்/iu],
    [/\b(?:yuran|fee|cost|bayaran)\b|கட்டணம்/iu, /\bRM\s*\d|\bpercuma\b|\bfree of charge\b|இலவசம்/iu]
];

const calendarTopics = [
    [/\b(?:deepavali|diwali)\b|தீபாவளி/iu, /hari deepavali/i],
    [/\b(?:tahun (?:baharu|baru) cina|chinese new year)\b|சீனப் புத்தாண்டு/iu, /tahun baharu cina/i],
    [/\b(?:raya puasa|aidilfitri|eid al.fitr)\b/iu, /hari raya puasa/i],
    [/\b(?:raya korban|aidiladha|eid al.adha)\b/iu, /hari raya korban/i],
    [/\b(?:wesak|vesak)\b/iu, /hari wesak/i],
    [/\b(?:pertengahan tahun|mid[- ]year)\b|ஆண்டின் நடுப்பகுதி/iu, /cuti pertengahan tahun/i],
    [/\b(?:akhir (?:tahun|persekolahan)|year[- ]end)\b/iu, /cuti akhir persekolahan/i],
    [/\b(?:cuti penggal|penggal\s+[12]\s+cuti|term(?:\s+[12])?\s+break)\b/iu, /cuti penggal/i],
    [/\b(?:mula|buka|bermula|start|starts|reopen|begins?)\b|தொடங்க/iu, /mula persekolahan/i]
];
const calendarDate = /\b\d{2}\.\d{2}\.(20\d{2})\b/g;
const historicalQuestion = historicalRequest;

export function supersededDocuments(store, question) {
    const hidden = new Set();
    if (historicalQuestion(question)) return hidden;
    const docs = store.supersessions();
    const predecessors = new Map(docs.map(doc => [doc.id,doc.supersedes]));
    for (const doc of docs) {
        if (doc.status !== 'published' || doc.visibility !== 'public') continue;
        for (let id=doc.supersedes; id && !hidden.has(id); id=predecessors.get(id)) hidden.add(id);
    }
    return hidden;
}

function calendarMatches(store, question, original, scope) {
    const topic = calendarTopics.find(([prompt]) => prompt.test(question) || prompt.test(original));
    const localScope = [scope.shortName, scope.state, scope.district].some(name => question.includes(name.toLowerCase()));
    const classification = !topic && localScope && /\bkumpulan\b/i.test(question);
    const isStart = topic?.[1].source === 'mula persekolahan';
    if (!classification && (!topic || (isStart &&
        (!/\b(?:sekolah|penggal|sesi|kumpulan|skawad)\b|பள்ளி/iu.test(question) ||
        /\b(?:cuti|pukul|jam|waktu|time|hour|registration|pendaftaran|enrolment|beroperasi|sejarah)\b/i.test(question))))) return null;
    const { groups } = scope;
    const year = question.match(/\b20\d{2}\b/)?.[0];
    const term = question.match(/\b(?:penggal|term)\s*([12])\b/i)?.[1];
    const isTerm = topic?.[1].source === 'cuti penggal';
    const rows = store.publicDocuments(scope.documentId);
    const matches = [];
    let hasCalendarTopic = false;
    for (const row of rows) {
        if (scope.hidden.has(row.id)) continue;
        const title = row.displayTitle || (row.title === row.category && row.filename ? row.filename.replace(/\.[^.]+$/, '') : row.title);
        for (const { reference, text } of JSON.parse(row.approved)) {
            const groupHeading = new RegExp('(?:^|\\n)KUMPULAN ' + scope.group + ':?\\s*\\nSekolah-sekolah[^\\n]*(?:\\n(?!\\s*\\n)[^\\n]*)?\\b' + scope.state + '\\b', 'iu');
            if (classification && groupHeading.test(text)) {
                const sourceYear = text.match(/\b(?:tahun )?(20\d{2})\b/i)?.[1];
                if (!year || sourceYear === year) return [{ title, documentId: row.id, reference, classification: true, calendar: true }];
            }
            if (classification) continue;
            for (const line of text.split(/\r?\n/)) {
                const match = /^Kumpulan ([AB])\s*\|\s*([^|]+)\|\s*(.+)$/i.exec(line.trim());
                if (!match || !topic[1].test(match[2])) continue;
                hasCalendarTopic = true;
                if (!groups.includes(match[1].toUpperCase())) continue;
                if (match[1].toUpperCase() === scope.group && geographicalScore(scope, title, '') < 0) continue;
                const wantedTerm = term || (isStart ? '1' : undefined);
                if ((isTerm || isStart) && wantedTerm && !new RegExp('penggal\\s*' + wantedTerm + '\\b', 'i').test(match[2])) continue;
                const dates = [...match[3].matchAll(calendarDate)];
                if (!dates.length || (year && !dates.some(date => date[1] === year))) continue;
                matches.push({ group: match[1].toUpperCase(), year: dates[0][1], title, documentId: row.id, reference, calendar: true,
                    event: match[2].trim().toLowerCase().replace(/^./, char => char.toUpperCase()).replace(/\bkpm\b/g, 'KPM'),
                    value: match[3], start: isStart, term: wantedTerm, festival: /\bKPM\b/i.test(match[2]),
                    additional: /\b(?:cuti|holiday|tambahan|extra|additional)\b/i.test(question + ' ' + original),
                    localScope: !scope.explicitGroup || localScope });
            }
        }
    }
    if (!matches.length) return hasCalendarTopic ? [] : null;
    matches.sort((a,b) => b.year.localeCompare(a.year));
    return groups.flatMap(group => {
        const match = matches.find(item => item.group === group);
        return match ? [match] : [];
    });
}
export function chunkText(text) {
    const output = [];
    let chunk = '';
    for (const sentence of text.split(/(?<=[.!?])\s+|\r?\n+/u).filter(Boolean)) {
        if (chunk && (chunk.length + sentence.length > 550)) {
            output.push(chunk);
            chunk = '';
        }
        let remainder = sentence;
        while (remainder.length > 550) {
            const split = remainder.lastIndexOf(' ', 550);
            const bound = split > 0 ? split : 550;
            output.push(remainder.slice(0, bound));
            remainder = remainder.slice(bound).trimStart();
        }
        chunk += (chunk ? ' ' : '') + remainder;
    }
    if (chunk) output.push(chunk);
    return output;
}


// More narrowly phrased requests can be private even without identifiers.
export function protectedKnowledgeQuestion(text) {
    return containsPrivateMaterial(text) || /\b(?:alamat rumah|home address|private phone|nombor telefon peribadi|kata laluan|password)\b/iu.test(text);
}

export function createKnowledgeResolver(store) {
    return {
        resolve(question, previous, now = new Date()) {
            if (containsPrivateMaterial(question) || (previous && containsPrivateMaterial(previous.question))) return { matches: [] };
            const period = schedulePeriod(question, now);
            const periodFollowUp = previous && periodOnly(question, now);
            const topic = periodFollowUp ? previous.question : question;
            const key = normalizeQuestion(topic);
            const scope = schoolScope(topic);
            const hidden = supersededDocuments(store,topic);
            const schoolFacts = schoolFactAnswer(question,previous,scope,store.publicDocuments().filter(doc => !hidden.has(doc.id) && /Jawatan[\s\S]*Nama|Bidang profil/i.test(doc.approved)));
            if (schoolFacts) return schoolFacts;
            const records = recordAnswer(question,previous,scope,
                store.publicDocuments().filter(doc=>!hidden.has(doc.id) && /Entiti/i.test(doc.approved) && /Liputan/i.test(doc.approved)));
            if (records?.matches) return records;
            if (records?.incomplete) {
                const fallback = records.staffing ? this.search('Bilangan guru dalam profil sekolah'+(records.year?' '+records.year:''))
                    .find(match=>/\bbilangan guru\b.*\b(?:ialah|seramai)\s+\d+/i.test(match.content)) : null;
                const notice=records.staffing ? (records.operation==='list' ? 'Senarai lengkap guru bagi setiap sesi belum dapat disahkan.' :
                    'Bilangan guru bagi setiap sesi belum dapat disahkan.') : 'Rekod lengkap untuk kiraan atau senarai ini belum tersedia.';
                if (!fallback) return {matches:[],clarification:notice};
                return {matches:[{...fallback,content:fallback.content+' '+notice,
                    paragraphs:[...fallback.paragraphs,[{text:notice}]],
                    context:{question:records.topic,documentId:fallback.context.documentId}}]};
            }
            const terms = keywords(key).filter(word => !/^(?:\d+|minggu|week|ke|hari|ini|depan|hadapan|lepas|lalu|today|tomorrow|yesterday|this|last|jadual|giliran|roster|schedule|senarai|list)$/.test(word));
            const candidates = store.publicDocuments(periodFollowUp ? previous.documentId : null)
                .filter(doc => {
                    const titleTerms = keywords(doc.title);
                    return !hidden.has(doc.id) && geographicalScore(scope, doc.title, '') >= 0 && terms.length &&
                        terms.every(term => titleTerms.some(word => nearToken(word, term)));
                });
            const schedules = candidates.filter(doc => scheduleTopic(doc.title) || scheduleTopic(topic));
            if (schedules.length) {
                const context = schedules.length === 1 ? { question: topic, documentId: schedules[0].id } : null;
                if (!period) return { matches: [], clarification: 'Untuk tarikh atau minggu yang mana?', context };
                const rows = schedules.flatMap(doc => scheduleRows(doc, period)
                    .filter(row => geographicalScore(scope, doc.title, row.roles.map(role => role.value).join(' ')) >= 0)
                    .map(row => composeSchedule(row, question)));
                if (rows.length === 1) return { matches: rows.map(answer => ({ ...answer, context })) };
                if (rows.length > 1) return { matches: [], clarification: 'Ada beberapa entri untuk tempoh itu. Nyatakan tarikh penuh, sesi atau nama jadual yang dimaksudkan.', context };
                return { matches: [], clarification: 'Tiada butiran jadual yang telah disemak untuk tempoh itu. Cuba tarikh atau minggu lain.', context };
            }
            if (terms.length <= 3 && candidates.length > 1 && intentFor(key) === 'general')
                return { matches: [], clarification: 'Dokumen mana yang anda maksudkan? ' + candidates.slice(0, 3).map(doc => doc.title).join('; ') + '.' };
            const matches = this.search(question, previous);
            if (matches.length || terms.length > 3 || candidates.length !== 1 || intentFor(key) !== 'general') return { matches };
            return { matches, clarification: 'Maklumat apa yang anda perlukan tentang ' + candidates[0].title + '? Contohnya tarikh, masa atau tempat.',
                context: { question: topic, documentId: candidates[0].id } };
        },
        search(question, previous) {
            if (containsPrivateMaterial(question)) return [];
            const normalized = normalizeQuestion(question);
            const intent = intentFor(normalized) === 'general' ? intentFor(question) : intentFor(normalized);
            const context = followUp(question, previous, intent);
            let topic = context?.question || question;
            if (containsPrivateMaterial(topic)) return [];
            if (context?.groupFollowUp) topic = topic.replace(/\b(?:kumpulan|group)\s*[ab](?:\s*(?:\/|dan|and|&|vs\.?)\s*[ab])?\b/gi, '') + ' ' + question;
            if (context?.year) topic = topic.replace(/\b20\d{2}\b/g, '') + ' ' + context.year;
            const hidden = supersededDocuments(store,topic);
            const scope = { ...schoolScope(topic), hidden,
                documentId: context?.year || hidden.has(context?.documentId) ? null : context?.documentId || null };
            const key = normalizeQuestion(topic);
            const requestedYear = key.match(/\b(?:19|20)\d{2}\b/)?.[0];
            const packet = (hit, answer) => answer && { ...answer, context: { question: topic, documentId: hit.documentId } };
            const calendar = calendarMatches(store, key, topic, scope);
            if (calendar) {
                const requestedIntent = context?.year && intent === 'general' ? intentFor(normalizeQuestion(topic)) : intent;
                return calendar.flatMap(hit => packet(hit, composeCalendar(hit, scope, requestedIntent)) || []);
            }
            const details = detailChecks.filter(([prompt]) => !['month','year'].includes(intent) && prompt.test(normalized));
            const terms = keywords(key).slice(0, 12);
            if (!terms.length) return [];
            const rank = (rows, approximate) => rows.flatMap(row => {
                if (hidden.has(row.documentId)) return [];
                if (row.supersedes && historicalQuestion(topic) && !requestedYear) return [];
                if (!details.every(([, evidence]) => evidence.test(row.content))) return [];
                if (requestedYear) {
                    const years = (row.title + ' ' + row.content).match(/\b(?:19|20)\d{2}\b/g) || [];
                    if ((years.length || row.supersedes) && !years.includes(requestedYear)) return [];
                }
                const geographical = geographicalScore(scope, row.title, row.content);
                if (geographical < 0 || !documentMatchesGroup(scope, row.title + ' ' + (row.section || row.content))) return [];
                const indexed = new Set(keywords(row.title + ' ' + row.content));
                const exact = terms.filter(term => indexed.has(term)).length;
                const fuzzy = approximate ? terms.filter(term => !indexed.has(term) &&
                    [...indexed].some(word => nearToken(term, word))).length : 0;
                if (exact + fuzzy < Math.min(terms.length, Math.max(2, Math.ceil(terms.length * .67)))) return [];
                if (fuzzy && !exact && terms.length > 1 && fuzzy < terms.length) return [];
                const answer = composeAnswer(row, topic, intent, scope);
                return answer ? [{ answer: packet(row, answer), score: exact * 6 + fuzzy * 4 + geographical,
                    current: !historicalQuestion(topic) && isCurrentKnowledge(row),
                    roleYear: /\bmenyenaraikan\b.+\bsebagai\b/i.test(row.content)
                        ? Number(row.content.match(/\b(?:19|20)\d{2}\b/)?.[0] || 0) : 0 }] : [];
            }).sort((a,b) => (a.roleYear && b.roleYear ? Number(b.current)-Number(a.current) || b.roleYear - a.roleYear : 0) ||
                b.score - a.score || Number(b.current)-Number(a.current))
                .slice(0, 3).map(item => item.answer);
            const exact = rank(store.findChunks(scope.documentId, terms, false), false);
            return exact.length ? exact : rank(store.findChunks(scope.documentId, terms, true), true);
        },
    };
}
