import { normalizeQuestion, keywords } from './offline/retrieval.js';
import { geographicalScore, schoolScope } from './offline/school-context.js';
import { historicalRequest, isCurrentKnowledge } from './offline/composition.js';
import { supersededDocuments } from './offline/knowledge-resolver.js';

const totals=/^Bilangan\s+(.+?)\s+(?:dalam profil sekolah|yang dicatat dalam profil sekolah)\s+((?:19|20)\d{2})\s+ialah\s+([\d,.]+)\.$/gim;
const qualifier=/^(?:jumlah|guru|kelas|murid|anggota|kumpulan|pelaksana|profil|rekod|catatan|dicatat|menyatakan|reported|records?|recorded|profile|were|was|bagi|berdasarkan|keseluruhan|semuanya|lain|sahaja|berapa|ramai|orang|tahun|sk|kampung|jawa|kebangsaan|pada|hingga|\d+)$/i;
const profileTerms=/^(?:alamat|lokasi|daerah|negeri|kod|sk|kampung|jawa|kebangsaan|butiran|dicatat|dicatatkan|sebenar|lengkap|bagi|rasmi|tahun|tersebut|this|\d+)$/i;

function managementScope(question,normalized,documents) {
    const topic=/\bpengurusan\s+(kokurikulum|organisasi|ppki)\b/.exec(normalized)?.[0];
    if (!topic || !/\b(?:skop|meliputi|merangkumi)\b/.test(normalized)) return null;
    const year=normalized.match(/\b(?:19|20)\d{2}\b/)?.[0];
    const scope=schoolScope(question);
    if (geographicalScore(scope,question,'')<0) return {matches:[],withheld:true};
    const hidden=supersededDocuments({supersessions:()=>documents},question);
    const candidates=documents.filter(doc=>!hidden.has(doc.id)&&(!year || doc.title.includes(year)))
        .sort((a,b)=>Number(isCurrentKnowledge(b))-Number(isCurrentKnowledge(a))||b.published.localeCompare(a.published));
    for (const doc of candidates) for (const {text,reference} of JSON.parse(doc.approved)) {
        const fact=text.split(/\r?\n/).find(line=>normalizeQuestion(line).startsWith(topic+' ') && /\b(?:meliputi|merangkumi)\b/i.test(line));
        if (fact) return {matches:[{content:fact,reference}],context:{question,documentId:doc.id}};
    }
    return {matches:[],withheld:true};
}

function profileField(question,normalized,documents) {
    const terms=keywords(normalized);
    if (terms.some(term=>!profileTerms.test(term)) ||
        !/\b(?:sekolah|skawad|kampung jawa 2)\b/.test(normalized)) return null;
    const field=/\balamat\b/.test(normalized)?'alamat':/\bkod\b/.test(normalized)?'kod':
        /\b(?:lokasi|daerah|negeri)\b/.test(normalized)?'lokasi':null;
    if (!field) return null;
    const scope=schoolScope(question);
    if (geographicalScore(scope,question,'')<0) return {matches:[],withheld:true};
    const year=normalized.match(/\b(?:19|20)\d{2}\b/)?.[0];
    if (field==='lokasi' && !year) return {matches:[{content:scope.name+' terletak di '+scope.district+', '+scope.state+', '+scope.country+'.'}]};
    if (field==='lokasi') return null;
    const hidden=supersededDocuments({supersessions:()=>documents},question);
    const pattern=field==='alamat'?/^Alamat sekolah\s*\|\s*([^\r\n]+)$/im:/^Kod sekolah SKAWAD ialah\s+([A-Z0-9]+)\./im;
    for (const doc of [...documents].sort((a,b)=>Number(isCurrentKnowledge(b))-Number(isCurrentKnowledge(a))||b.published.localeCompare(a.published))) {
        if (hidden.has(doc.id) || (year && !doc.title.includes(year))) continue;
        for (const {text,reference} of JSON.parse(doc.approved)) {
            const hit=pattern.exec(text);
            if (hit) return {matches:[{content:(field==='alamat'?'Alamat SKAWAD ialah ':'Kod sekolah SKAWAD ialah ')+hit[1]+'.',reference}],
                context:{question,documentId:doc.id}};
        }
    }
    return {matches:[],withheld:true};
}

export function profileCount(question,previous,documents) {
    const normalized=normalizeQuestion(question);
    const follow=/^(?:tahun\s+)?((?:19|20)\d{2})(?:\s+pula)?$/i.exec(normalized);
    let metric=follow ? previous?.profileMetric : null;
    if (!metric) {
        if (!/\bjumlah\b/.test(normalized) || keywords(normalized).some(term=>!qualifier.test(term)))
            return profileField(question,normalized,documents) || managementScope(question,normalized,documents);
        metric=/\b(?:anggota )?kumpulan pelaksana\b/.test(normalized)?'anggota kumpulan pelaksana':
            /\bguru\b/.test(normalized)?'guru':/\bkelas\b/.test(normalized)?'kelas':/\bmurid\b/.test(normalized)?'murid':null;
    }
    if (!metric) return null;
    const year=normalized.match(/\b(?:19|20)\d{2}\b/)?.[0];
    const scope=schoolScope(question);
    if (geographicalScore(scope,question,'')<0) return {matches:[],withheld:true};
    const hidden=supersededDocuments({supersessions:()=>documents},question);
    const facts=documents.flatMap(doc=>hidden.has(doc.id)?[]:JSON.parse(doc.approved).flatMap(({text,reference})=>
        [...text.matchAll(totals)].filter(match=>match[1].toLowerCase()===metric && (!year || year===match[2]))
            .map(match=>({doc,reference,year:match[2],content:match[0]}))));
    facts.sort((a,b)=>Number(!year&&!historicalRequest(question)&&isCurrentKnowledge(b.doc))-Number(!year&&!historicalRequest(question)&&isCurrentKnowledge(a.doc))||
        b.year.localeCompare(a.year)||b.doc.published.localeCompare(a.doc.published));
    const fact=facts[0];
    if (!fact) return {matches:[],withheld:true};
    return {matches:[{content:fact.content,reference:fact.reference}],context:{question,documentId:fact.doc.id,profileMetric:metric}};
}
