
                import documents from './public-knowledge.js';
                import {calendarKnowledge,publishedCalendar} from '../calendar-knowledge.js';
                import {profileCount} from '../profile-counts.js';
                const calendar=publishedCalendar(documents,schoolAnnouncementGroups(schoolKnowledge.calendar.events).flatMap(row=>{
                    const dates=schoolDateRange(row.date);
                    return dates?[{title:row.title,...dates}]:[];
                }));
            
import { chunkText, createKnowledgeResolver, protectedKnowledgeQuestion } from './knowledge-resolver.js';
import { followUp, keywords, normalizeQuestion } from './retrieval.js';
import { intentFor } from './composition.js';

const published = documents.map(doc=>({
    ...doc,status:'published',visibility:'public',approved:JSON.stringify(doc.excerpts)
}));
const chunks = documents.flatMap(doc=>doc.excerpts.flatMap(({reference,text})=>chunkText(text).map(content=>({
    documentId:doc.id,title:doc.title,category:doc.category,supersedes:doc.supersedes,confirmed_current:doc.confirmed_current,
    reference,section:text,content,terms:new Set(keywords(doc.title+' '+content+' '+doc.displayTitle))
}))));
const resolver = createKnowledgeResolver({
    supersessions:()=>published.filter(doc=>doc.supersedes),
    publicDocuments:id=>published.filter(doc=>!id||doc.id===id),
    findChunks:(id,terms,approximate)=>chunks.filter(row=>(!id||row.documentId===id)&&
        (approximate||terms.some(term=>row.terms.has(term))))
});
const unsupportedCalendar = /\b(?:cuti\s+(?:penggal|pertengahan|tengah)|term(?:\s+\d+)?\s+break|school (?:term|reopen|start))\b/i;
const outsideVenue = /\b(?:venue|tempat|lokasi)\b/i;
const activity = /\b(?:competition|contest|meeting|event|pertandingan|mesyuarat|program)\b/i;

window.skawadOfflineKnowledge = {
    isShortFollowUp(question) {
        return !!followUp(question,{question:'previous',documentId:'previous'},intentFor(normalizeQuestion(question)));
    },
    answer(question,previous) {
        if ([question,previous?.question].some(text=>text&&protectedKnowledgeQuestion(text))) return {withheld:true};
        const result=calendarKnowledge(question,previous,calendar) || profileCount(question,previous,published) || resolver.resolve(question,previous);
        return result.matches.length||result.clarification ? result :
            {...result,withheld:unsupportedCalendar.test(question)||/\bmula\b/.test(normalizeQuestion(question))&&/\b(?:sekolah|penggal|skawad)\b/.test(normalizeQuestion(question))||(outsideVenue.test(question)&&activity.test(question))};
    }
};
