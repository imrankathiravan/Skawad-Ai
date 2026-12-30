import { answerPacket, historicalRequest, isCurrentKnowledge } from './composition.js';
import { nearToken, normalizeQuestion } from './retrieval.js';
import { geographicalScore } from './school-context.js';

const words = text => normalizeQuestion(text).split(/\s+/).filter(Boolean);
const rolePrefix = /\bpenolong kanan\b/;
const historicalYear = text => text.match(/\b20\d{2}\b/)?.[0];
const filler = /^(?:siapa|who|sape|sapakah|siapakah|which|is|the|for|our|yang|nama|apa|apakah|orang|kat|di|at|school|sekolah|skawad|sk|kampung|jawa|2|tahun|untuk|itu|ini|ni|tu|pula|kan|sekarang|terkini|current|dulu|dahulu|ada|kah|nak|tahu|rasmi|ya|ye|please)$/;

function table(documents,header,scope) {
    return documents.flatMap(doc => JSON.parse(doc.approved).flatMap(({reference,text})=>{
        if (geographicalScore(scope,doc.title,'')<0) return [];
        const lines=text.trim().split(/\r?\n/);
        const heading=lines.findIndex(line=>header.test(line.trim()));
        if (heading<0) return [];
        const year=/^Tahun rekod\s*:\s*(20\d{2})$/im.exec(text)?.[1];
        return lines.slice(heading+1).map(line=>line.split('|').map(cell=>cell.trim()))
            .filter(row=>row.length>=2 && row[0] && row[1] && row[1]!=='-')
            .map(row=>({...doc,reference,year,key:row[0],value:row[1],detail:row[2]||''}));
    }));
}


// Display honorifics for the reviewed school leadership roster without altering
// the original handbook excerpts or inferring a title for unlisted names.
const leadershipTitles = new Map([
    ['sahazian binti hj ahmad talib','Puan'],
    ['abdul halim bin arsad','Encik'],
    ['ganesh peremnath a/l selva rajoo','Encik'],
    ['soraya nita binti othman','Puan'],
    ['zaleha binti hamid','Puan'],
    ['nor laily binti mohd yusof','Puan']
]);
function leadershipName(name) {
    const title=leadershipTitles.get(name.trim().toLowerCase());
    return title ? title+' '+name : name;
}

function result(hit,question,before,detail,after='.') {
    const answer=answerPacket(hit,before,detail,after);
    return {matches:[hit.id ? {...answer,context:{question,documentId:hit.id}} : answer]};
}

// Current leadership and former leadership are separate, verified roles.
// A confirmation date is not an appointment date or a complete historical record.
function headteacher(question,docs,scope) {
    const normalized=normalizeQuestion(question);
    if (!/\bguru besar\b/.test(normalized) || historicalYear(normalized)) return null;
    const request=words(normalized).filter(word=>!filler.test(word)&&
        !['guru','besar','mantan','baharu','baru','dulu','dahulu','sebelum','terdahulu','status','jawatan','name','whos','currently','now','new','headteacher','headmistress'].includes(word));
    if (request.length) return null;
    const former=/\b(?:mantan|dulu|dahulu|sebelum|terdahulu)\b/.test(normalized);
    const role=former?'mantan guru besar':'guru besar';
    const row=table(docs,/^Jawatan\s*\|\s*Nama(?:\s*\|\s*Bidang)?$/i,scope)
        .filter(item=>normalizeQuestion(item.key)===role && isCurrentKnowledge(item))
        .sort((a,b)=>String(b.published).localeCompare(String(a.published)))[0];
    if (!row) return null;
    return result(row,question,(former?'Mantan Guru Besar':'Guru Besar')+' ialah ',leadershipName(row.value));
}

function roles(question,previous,docs,scope) {
    const normalized=normalizeQuestion(question);
    const prior=previous && normalizeQuestion(previous.question);
    const rows=table(docs,/^Jawatan\s*\|\s*Nama(?:\s*\|\s*Bidang)?$/i,scope);
    const direct=rolePrefix.test(normalized);
    const request=words(normalized).filter(word=>!filler.test(word)&&!/^20\d{2}$/.test(word));
    const follow=prior && rolePrefix.test(prior) && request.length>0 && request.length<=3 &&
        rows.some(row=>request.every(word=>words(row.key).some(term=>nearToken(word,term))));
    if (!direct && !follow) return null;
    const year=historicalYear(normalized) || (follow && historicalYear(prior));
    const historical = historicalRequest(question) || !!year;
    const matching=rows.filter(row=>rolePrefix.test(normalizeQuestion(row.key)) && (!year || year===row.year) &&
        (!historical || year || (!isCurrentKnowledge(row) && row.year)))
        .sort((a,b)=>(historical ? 0 : Number(isCurrentKnowledge(b))-Number(isCurrentKnowledge(a))) ||
            String(b.year||'').localeCompare(String(a.year||'')) || String(b.published).localeCompare(String(a.published)));
    const descriptors=request.filter(word=>!['penolong','kanan','sesi','bidang','skop','tugas','jawatan','tanggungjawab',
        'bertanggungjawab','urus','menjaga','atas','handle','in','charge','of','pada','masa','lalu','sebelum','historical','previously','baharu','baru','new','now','currently'].includes(word));
    if (!matching.length) return {matches:[],clarification:'Rekod Penolong Kanan yang disahkan untuk tempoh itu belum tersedia.'};
    const selected=descriptors.length
        ? matching.filter(row=>descriptors.every(word=>words(row.key).some(term=>nearToken(word,term)))) : [];
    const options=[...new Set(matching.map(row=>row.key.replace(/^Penolong Kanan\s+/i,'')))];
    if (!selected.length) return {matches:[],clarification:'Penolong Kanan yang mana? Pilih '+options.join(', ')+'.',
        context:{question:year?'Penolong Kanan '+year:'Penolong Kanan',documentId:matching[0].id}};
    const row=selected[0];
    if (/\b(?:tugas|skop|tanggungjawab|bertanggungjawab|urus|menjaga)\b/i.test(normalized)) {
        if (!row.detail) return {matches:[],clarification:'Butiran tugas yang disahkan belum tersedia.'};
        return result(row,row.key+(year?' '+year:''),'Bidang '+row.key+' merangkumi ',row.detail);
    }
    return result(row,row.key+(year?' '+year:''),row.key+' ialah ',leadershipName(row.value));
}

function profile(question,docs,scope) {
    const normalized=normalizeQuestion(question);
    const terms=words(normalized);
    const hasSchool=terms.some(word=>['sekolah','skawad'].includes(word)) || normalized.includes('kampung jawa 2');
    const remaining=terms.filter(word=>!filler.test(word)&&!['what','of','lokasi','alamat','daerah','negeri','penuh','singkatan','mean','means','kepanjangan','berada','mana','country','malaysia'].includes(word));
    if (remaining.length || (!hasSchool && !/^(?:alamat|lokasi|daerah|negeri)$/.test(normalized))) return null;
    const field=terms.find(word=>['alamat','lokasi','daerah','negeri'].includes(word));
    const internal={title:'Profil SKAWAD',reference:'Konteks sekolah'};
    if (field==='alamat') {
        const row=table(docs,/^Bidang profil\s*\|\s*Nilai$/i,scope).find(item=>/^alamat sekolah$/i.test(item.key));
        return row ? result(row,question,'Alamat SKAWAD ialah ',row.value) : null;
    }
    if (field==='daerah') return result(internal,question,'SKAWAD terletak di daerah ',scope.district);
    if (field==='negeri') return result(internal,question,'SKAWAD terletak di ',scope.state);
    if (field==='lokasi' || /\bmana\b/.test(normalized))
        return result(internal,question,scope.name+' terletak di ',[scope.district,scope.state,scope.country].join(', '));
    if (hasSchool && /\b(?:nama|singkatan|kepanjangan|means?|apa)\b/.test(normalized) && !/\bjenis\b/.test(normalized))
        return result(internal,question,'SKAWAD ialah singkatan bagi ',scope.name);
    return null;
}

export function schoolFactAnswer(question,previous,scope,docs) {
    return headteacher(question,docs,scope) || roles(question,previous,docs,scope) || profile(question,docs,scope);
}
