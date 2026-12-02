const expiry = 5 * 60 * 1000;
export const referenceWords = /\b(?:tadi|tersebut|yang itu|yang sama|itu)\b/i;
export const dateWords = /\b(?:hari ini|esok|lusa|semalam|minggu|bulan|\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}|\d{1,2}\s+(?:januari|februari|mac|april|mei|jun|julai|ogos|september|oktober|november|disember))\b/i;

export function createConversation(clock = () => Date.now()) {
    let active = null;
    const state = {
        drafts:{presence:null,attendance:null,announcement:null,knowledge:null},
        clarification:null,
        pending:null,
        busy:false,
        lastSuccessfulAction:null,
        remember(module, intent, references = {}) {
            const same = this.current(module);
            const date = references.event?.date || references.selection?.date || references.date ||
                (references.start && references.start===references.end ? references.start : null);
            active = {module,intent,references,recordId:references.event?.id || references.id || references.selection || null,
                resolvedDate:date || (references.start && references.end!==references.start ? null : same?.resolvedDate) || null,timestamp:clock()};
        },
        current(module) {
            if (!active || clock()-active.timestamp>=expiry || (module && active.module!==module)) return null;
            return active;
        },
        setDraft(module, payload, {field = payload?.field, partial = payload?.partial} = {}) {
            this.drafts[module]=payload;
            if (payload && !payload.read) {
                if (this.clarification && this.clarification.module!==module) this.drafts[this.clarification.module]=null;
                this.clarification={module,task:payload.mode || payload.task || 'complete',known:payload,
                    recordId:payload.id || payload.selection || null,missing:[field || 'details'],partial,expiresAt:clock()+expiry};
            } else if (this.clarification?.module===module) this.clarification=null;
        },
        confirm(card) {
            this.pending={...card,expiresAt:clock()+expiry};
        },
        completed(module, result) {
            this.remember(module,'save',result.references);
            this.lastSuccessfulAction={module,recordId:this.current(module).recordId,known:result.references,timestamp:clock()};
        },
        expire() {
            if (this.busy || this.pending?.saving) return;
            if (active && clock()-active.timestamp>=expiry) active=null;
            let expired=null;
            if (this.clarification && clock()>=this.clarification.expiresAt) {
                expired=this.clarification;
                this.drafts[this.clarification.module]=null;
                this.clarification=null;
            }
            if (this.pending && clock()>=this.pending.expiresAt) this.pending.cancel('Pengesahan tamat tempoh. Mulakan semula tindakan.');
            const announcement=this.drafts.announcement;
            if (announcement?.expiresAt && clock()>=announcement.expiresAt) announcement.cancel('Draf pengumuman tamat tempoh.');
            return expired;
        },
        reset() { active=null; }
    };
    return state;
}

export function contextualQuestion(text, conversation) {
    const active = conversation.current();
    if (!active || !referenceWords.test(text)) return text;
    const ref = active.references;
    if (active.module==='attendance' && ref.selection) {
        const {year,classId,date} = ref.selection;
        const template = /\b(?:murid|hadir|kehadiran|kelas|tukar|ubah|betul(?:kan)?)\b/i;
        if (!template.test(text)) return text;
        const explicitClass = /\b(?:tahun|darjah|kelas\s+(?:demo\s+)?[ab]|amanah)\b/i.test(text);
        if (explicitClass) return text;
        let resolved = text.replace(referenceWords,'').replace(/[?.!]\s*$/,'').replace(/\bkelas\s*$/i,'').trim();
        if (ref.student && /\bmurid\s+(?:(?:tadi|tersebut)|yang itu)\b/i.test(text)) {
            resolved=resolved.replace(/\bmurid\b/i,ref.student);
        }
        return resolved+' dalam kelas Tahun '+year+' Kelas Demo '+classId.toUpperCase()+(dateWords.test(text)?'':' pada '+date);
    }
    if (active.module==='presence' && ref.start && !dateWords.test(text) && /\b(?:keberadaan|guru|cikgu|tempoh)\b/i.test(text)) {
        return text.replace(referenceWords,'').replace(/[?.!]\s*$/,'').trim()+' '+ref.start+(ref.end && ref.end!==ref.start?' hingga '+ref.end:'');
    }
    return text;
}
