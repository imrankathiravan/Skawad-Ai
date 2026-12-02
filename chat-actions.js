import { displayDate, parse, days, read, insert, nameKey } from './presence-store.js';
import { interpret, expandDateWords, dateRange, partialDate } from './interpret.js';
import { attendanceRequest, prepareAttendance, attendanceAnswer } from './attendance-actions.js';
import { announcementIntent, prepareDraft, reviseDraft, retrieveAnnouncements, publishAnnouncement, matchAnnouncementEdit, unfinishedAnnouncementEdit } from './announcement-actions.js';
import { isSchoolCalendarQuery } from './calendar-knowledge.js';
import { classifyIntent } from './intent-router.js';
import { createConversation, contextualQuestion, referenceWords } from './conversation-context.js';

const form = document.getElementById('chatForm');
const input = document.getElementById('userInput');
const messages = document.getElementById('chatMessages');
const conversation = createConversation();
window.skawadConversation = {
    knowledge: () => conversation.current('knowledge')?.references ?? null,
    normalize: expandDateWords,
    storeKnowledge: (question,value,clarification) => {
        const previous=conversation.clarification;
        if (previous && previous.module!=='knowledge') conversation.setDraft(previous.module,null);
        conversation.remember('knowledge','query',{question,value});
        conversation.setDraft('knowledge',clarification && value ? {task:'query',field:'knowledge-detail',question,value}:null);
    }
};

function bubble(text, sender = 'bot') {
    const element = document.createElement('div');
    element.className = sender + '-message';
    element.textContent = text;
    messages.append(element);
    return element;
}

const format = date => displayDate.format(parse(date));
const period = ({ start, end }) => start === end ? format(start) : format(start) + ' hingga ' + format(end);
const reasonLabel = record => record.detail ? record.reason + ': ' + record.detail : record.reason;
const scroll = () => { messages.scrollTop = messages.scrollHeight; };

function presenceConfirmation(record) {
    const id = crypto.randomUUID();
    return {
        title:'Sahkan rekod guru rekaan sebelum menyimpan.',
        fields:[
            ['Nama Guru', record.name], ['Kategori Guru', record.category], ['Sebab', reasonLabel(record)],
            ['Tarikh Mula', format(record.start)], ['Tarikh Tamat', format(record.end)],
            ['Tempoh', days(record.start, record.end) + ' hari kalendar']
        ],
        save: async () => await insert({ ...record,id })
            ? {message:'Rekod demo disimpan. Lihat Semak Keberadaan Guru.',references:{...record,id}} : 'Rekod demo yang sama sudah wujud.',
        href:'keberadaan-guru.html?tarikh=' + encodeURIComponent(record.start) + '#review-date',
        link:'Semak Keberadaan Guru'
    };
}

function showConfirmation(action, module) {
    if (module!=='presence' && module!=='attendance') throw Error('Modul ini tidak menyokong tindakan simpan.');
    const card = bubble(action.title);
    card.classList.add('action-confirmation');
    const list = document.createElement('dl');
    for (const [label, value] of action.fields) {
        const term = document.createElement('dt');
        term.textContent = label;
        const description = document.createElement('dd');
        description.textContent = value;
        list.append(term, description);
    }
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const confirm = document.createElement('button');
    const cancel = document.createElement('button');
    confirm.type = cancel.type = 'button';
    confirm.textContent = action.button || 'Sahkan dan Simpan';
    cancel.textContent = 'Batal';
    const close = message => {
        confirm.disabled = cancel.disabled = true;
        status.textContent = message;
        conversation.pending = null;
        scroll();
    };
    conversation.confirm({module,task:action.button || 'save',known:action.fields,cancel: (message='Tindakan dibatalkan.') => close(message)});
    confirm.addEventListener('click', async () => {
        conversation.expire();
        if (!conversation.pending || confirm.disabled) return;
        conversation.pending.saving = true;
        confirm.disabled = cancel.disabled = true;
        try {
            const saved = await action.save();
            if (saved.references) conversation.completed(module,saved);
            close(saved.message || saved);
            const link = document.createElement('a');
            link.href = action.href;
            link.textContent = action.link;
            card.append(link);
            scroll();
        } catch (error) {
            close(error.code==='ATTENDANCE_CHANGED' ?
                'Rekod berubah sejak kad pengesahan disediakan. Hantar semula arahan untuk menyemak perubahan terkini.' :
                'Rekod tidak dapat disimpan. Cuba mulakan semula tindakan.');
        }
        input.focus({ preventScroll: true });
    });
    cancel.addEventListener('click', () => {
        if (cancel.disabled) return;
        conversation.pending?.cancel();
        input.focus({ preventScroll: true });
    });
    card.append(list, confirm, cancel, status);
}

function showAnnouncement(value, original = null) {
    const card = bubble(original ? 'Pratonton pindaan pengumuman demo' : 'Pratonton pengumuman demo');
    card.classList.add('action-confirmation', 'announcement-action');
    if (original) {
        const previous=document.createElement('p');
        previous.className='announcement-original';
        previous.textContent='Sebelum pindaan\n'+original.title+'\n'+original.message;
        card.append(previous);
    }
    const editor = document.createElement('form');
    const control = (label, tag, content, limit) => {
        const wrapper = document.createElement('label');
        wrapper.textContent = label;
        const field = document.createElement(tag);
        field.value = content;
        field.maxLength = limit;
        field.required = true;
        wrapper.append(field);
        editor.append(wrapper);
        return field;
    };
    const title = control('Tajuk', 'input', value.title, 120);
    const message = control('Maklumat', 'textarea', value.message, 2000);
    const confirm = document.createElement('button');
    const cancel = document.createElement('button');
    const status = document.createElement('p');
    status.setAttribute('role','status');
    confirm.type = 'submit';
    confirm.textContent = original ? 'Sahkan dan Kemas Kini' : 'Sahkan dan Terbitkan';
    cancel.type = 'button';
    cancel.textContent = 'Batal';
    editor.append(confirm,cancel,status);
    card.append(editor);
    const disabled = value => { title.disabled = message.disabled = confirm.disabled = cancel.disabled = value; };
    const close = text => {
        disabled(true);
        status.textContent = text;
        conversation.setDraft('announcement',null);
        scroll();
    };
    const read = () => ({title:title.value,message:message.value});
    conversation.setDraft('announcement',{
        read,
        update(value) {title.value=value.title; message.value=value.message; status.textContent='Draf dikemas kini. Semak sebelum menerbitkan.';},
        expiresAt:Date.now()+5*60*1000,
        cancel:(message='Draf pengumuman dibatalkan.')=>close(message)
    });
    cancel.addEventListener('click',()=>{conversation.drafts.announcement?.cancel(); input.focus({preventScroll:true});});
    editor.addEventListener('submit', async event=>{
        event.preventDefault();
        conversation.expire();
        if (confirm.disabled || event.submitter !== confirm) return;
        const draft = read();
        disabled(true);
        conversation.busy = true;
        try {
            const result = await publishAnnouncement(draft, () => window.isSecureContext &&
                document.querySelector('meta[name="skawad-preview"]')?.content === 'v28-routing-fictional',original);
            if (result.id) conversation.completed('announcement',{references:{id:result.id}});
            close(result.message);
            const link = document.createElement('a');
            link.href='pengumuman.html';
            link.textContent='Buka Pengumuman';
            status.append(' ',link);
        } catch (error) {
            disabled(false);
            status.textContent = error.message || 'Pengumuman tidak dapat diterbitkan.';
        } finally {
            conversation.busy = false;
            input.focus({preventScroll:true});
        }
    });
}

function routeAnnouncement(text, kind) {
    const clarification=conversation.drafts.announcement;
    const waitingEdit=clarification?.task==='new-edit-value' ? clarification : clarification?.change;
    if (waitingEdit && /^\s*(?:tukar|ubah|pinda)\b/i.test(text)===false && kind!=='query') {
        text=waitingEdit.text+' kepada '+text;
        if (clarification.change) delete clarification.change;
        else conversation.setDraft('announcement',null);
        kind='update';
    }
    if (kind==='update' && unfinishedAnnouncementEdit.test(text) && !/\b(?:kepada|menjadi|ke)\s+/i.test(text)) {
        const field=text.match(unfinishedAnnouncementEdit)[1].toLowerCase();
        const missing={task:'new-edit-value',field,text:text.replace(/[.!?]$/,'')};
        if (clarification?.read) clarification.change=missing;
        else conversation.setDraft('announcement',missing);
        bubble('Nyatakan '+field+' baharu untuk pengumuman tersebut.');
        return;
    }
    if (kind === 'query') {
        const previous = conversation.current('announcement')?.references;
        const deictic = referenceWords.test(text) && !/\b(?:mengenai|tentang|berkaitan|hari ini|terkini|baharu|belum dibaca)\b/i.test(text);
        if (deictic && !previous?.id) {
            bubble('Pengumuman yang dirujuk belum dikenal pasti. Nyatakan tajuk atau topiknya.');
            return;
        }
        const loaded = retrieveAnnouncements(text,new Date(),deictic ? previous.id : null);
        conversation.remember('announcement','query',{id:loaded.id});
        bubble(loaded.message);
    }
    else if (conversation.drafts.announcement?.read) {
        const revised = reviseDraft(text, conversation.drafts.announcement.read());
        if (revised) {
            conversation.drafts.announcement.update(revised);
            bubble('Draf dikemas kini. Semak kad pengumuman sebelum menerbitkan.');
        } else bubble('Untuk mengubah draf, gunakan “Tukar tajuk kepada …”, “Ubah maklumat kepada …” atau edit terus pada kad.');
    } else if (kind==='update' || conversation.drafts.announcement?.task==='choose-update') {
        const previous=conversation.drafts.announcement;
        if (previous?.task==='choose-update') {
            const id=previous.ids[Number(text.trim())-1];
            if (!id) {
                bubble('Pilih nombor pengumuman daripada senarai, atau taip Batal.');
                return;
            }
            ({text}=previous);
            const entry=matchAnnouncementEdit(text,id,true)[0];
            if (!entry) {
                conversation.setDraft('announcement',null);
                bubble('Pengumuman itu sudah berubah. Nyatakan semula tajuk pengumuman.');
                return;
            }
            return previewAnnouncementChange(text,entry);
        }
        const matches=matchAnnouncementEdit(text,conversation.current('announcement')?.references.id);
        if (!matches.length) bubble('Pengumuman demo yang dimaksudkan belum dikenal pasti. Nyatakan tajuk atau pilih pengumuman terlebih dahulu.');
        else if (matches.length===1) previewAnnouncementChange(text,matches[0]);
        else {
            conversation.setDraft('announcement',{task:'choose-update',field:'announcement',text,ids:matches.map(entry=>entry.groupId)});
            bubble('Beberapa pengumuman sepadan. Balas dengan nombor pilihan:\n'+matches.map((entry,index)=>
                (index+1)+'. '+entry.title+' — '+entry.message).join('\n'));
        }
    } else {
        const prepared = prepareDraft(text);
        if (prepared.draft) showAnnouncement(prepared.draft);
        else {
            conversation.setDraft('announcement',{awaiting:true,task:'create',field:'message'});
            bubble(prepared.message);
        }
    }
}

function previewAnnouncementChange(text, original) {
    const proposed=reviseDraft(text,original);
    if (!proposed) {
        conversation.remember('announcement','query',{id:original.groupId});
        showAnnouncement(original,original);
        bubble('Bahagian yang hendak diubah belum jelas. Edit Maklumat pada kad atau nyatakan perincian yang hendak diganti.');
        return;
    }
    showAnnouncement(proposed,original);
}

function answerSearch(filter, id) {
    const teacherKey=value=>nameKey(value).replace(/^cikgu\s+/,'');
    const matches = read().filter(record =>
        (!id || record.id===id) &&
        (!filter.name || teacherKey(record.name)===teacherKey(filter.name)) &&
        record.start <= filter.end && filter.start <= record.end &&
        (!filter.category || record.category === filter.category) &&
        (!filter.reason || record.reason === filter.reason));
    const count = new Set(matches.map(record => nameKey(record.name))).size;
    const scope = [period(filter), filter.category, filter.reason].filter(Boolean).join(' · ');
    conversation.remember('presence','query',matches.length===1?{...matches[0],start:filter.start,end:filter.end}:{start:filter.start,end:filter.end});
    if (!count) return scope + '\nTiada rekod keberadaan guru dalam demo.';
    const heading = scope + '\nJumlah guru dengan rekod: ' + count;
    if (filter.count) return heading;
    const lines = matches.sort((a,b) => a.name.localeCompare(b.name, 'ms-MY'))
        .map(record => '• ' + record.name + ' — ' + reasonLabel(record) + ' (' + period(record) + ')');
    return heading + '\n' + lines.join('\n');
}

const operationalInstruction = /^(?:(?:tolong|sila|boleh(?: tolong)?)\s+)*(?:masukkan|jadualkan|cipta|buat(?:kan)?|sediakan|tambah(?:kan)?|catat(?:kan)?|rekod(?:kan)?|tukar|ubah|pinda|kemas kini|alih(?:kan)?|terbitkan|batal(?:kan)?|padam(?:kan)?|hantar(?:kan)?|simpan)\b/i;
const calendarTarget = /\b(?:takwim|kalendar|cuti (?:sekolah|umum)|tarikh penggal|penggal persekolahan)\b/i;
const explicitNotice = /^(?:(?:tolong|sila)\s+)*(?:maklumkan|ingatkan|sampaikan|(?:buat(?:kan)?|sediakan|tulis|cipta|terbitkan)\s+(?:satu\s+)?pengumuman)\b/i;

function routeAction(text) {
    const isRevision=text=>/^(?:(?:tolong|sila)\s+)*(?:tukar|ubah|pinda|alih(?:kan)?|kemas kini)\b/i.test(text);
    const active = conversation.current();
    const waiting=conversation.clarification;
    const analysis=classifyIntent(text,waiting?.module);
    text=analysis.text;
    if (/^(?:(?:tolong|sila)\s+)?jangan\s+(?:rekod(?:kan)?|catat(?:kan)?|simpan|tandakan|terbitkan|ubah|padam)\b/i.test(text) ||
        ['presence','attendance','announcement'].includes(analysis.module) && /^(?:kalau|sekiranya|jika|andaikata|mungkin)\b/i.test(text)) {
        return {module:'clarify',message:'Tiada rekod disediakan. Jika anda hendak meneruskan, nyatakan tindakan yang pasti.'};
    }
    if (waiting && waiting.module!=='knowledge' && analysis.module==='knowledge' && analysis.intent==='query' &&
        /^(?:siapa(?:kah)?|apa(?:kah)?|bila(?:kah)?|berapa(?:kah)?|di mana(?:kah)?|how|when|what|who|where)\b\s+\S/i.test(text)) {
        // A complete new question must not be consumed as a field in an unrelated draft.
        return null;
    }
    if (analysis.module==='clarify') return {module:'clarify',message:'Ayat ini menyebut keberadaan guru dan kehadiran murid. Tindakan mana yang perlu dibuat dahulu?'};
    if (!explicitNotice.test(text) && (analysis.module==='calendar' && analysis.intent!=='query' || operationalInstruction.test(text) &&
        (calendarTarget.test(text) || active?.references.value?.calendarQuery && /^(?:tukar|ubah|pinda|batal(?:kan)?|padam(?:kan)?)\b/i.test(text) &&
        /\b(?:kepada|tadi|tersebut|yang itu)\b/i.test(text) && !announcementIntent(text)))) {
        return {module:'calendar',message:'Takwim Sekolah ialah baca sahaja. Acara dan tarikh rasmi hanya boleh dikemas kini melalui dokumen yang disemak dan diterbitkan.'};
    }
    if (isSchoolCalendarQuery(text)) return null;
    const editingAnnouncement=active?.module==='announcement' && isRevision(text) &&
        (/^(?:tukar|ubah|pinda|alih(?:kan)?|kemas kini)\s+(?:(?:tarikh|masa|tempat|lokasi)\s+)?(?:kepada|menjadi|ke)\b/i.test(text) || unfinishedAnnouncementEdit.test(text));
    const kind = announcementIntent(text) || (editingAnnouncement?'update':analysis.module==='announcement' && analysis.intent==='declare'?'create':null);
    const explicitModule=kind?'announcement':analysis.module!=='knowledge' && analysis.intent!=='followup'?analysis.module:
        /\b(?:keberadaan guru|rekodkan cikgu)\b/i.test(text)?'presence':
        /\b(?:kehadiran|murid)\b/i.test(text) && /\b(?:tahun|kelas|murid|hari ini|esok)\b/i.test(text)?'attendance':null;
    if (waiting && explicitModule && waiting.module!==explicitModule) {
        conversation.setDraft(waiting.module,null);
        conversation.reset();
    }
    if (['choose-update','new-edit-value'].includes(conversation.drafts.announcement?.task) || conversation.drafts.announcement?.change) {
        if (!explicitModule || explicitModule==='announcement') return {kind:'update',announced:true};
    }
    if (active?.module==='announcement' && /^pengumuman\b/i.test(text) && referenceWords.test(text)) return {kind:'query',announced:true};
    if (conversation.drafts.announcement?.read && reviseDraft(text,conversation.drafts.announcement.read())) return {announced:true};
    if (!conversation.drafts.presence && !conversation.drafts.attendance && (kind || conversation.drafts.announcement && (
        /^(?:tukar|ubah|betul(?:kan)?|kemas kini|ganti|tambah(?:kan)?|terbitkan|sahkan)\b/i.test(text) ||
        conversation.drafts.announcement.awaiting && !/\?\s*$/.test(text)))) return {kind,announced:true,actionText:text};
    let resolved = contextualQuestion(text,conversation);
    if (waiting?.module==='presence' && conversation.drafts.presence && waiting.partial && /^(?:tahun\s+)?\d{4}[.!]?$/i.test(resolved))
        resolved=waiting.partial+' '+resolved.match(/\d{4}/)[0];
    if (active?.module==='presence' && active.references.id && /^\s*(?:siapa|apa|berapa|semak)\b/i.test(text) &&
        /\b(?:guru|cikgu)\s+(?:tersebut|tadi|yang itu)\b/i.test(text) && !/\b(?:hari ini|esok|lusa|minggu|bulan|\d{1,4})\b/i.test(text)) {
        return {presenceRecord:active.references.id};
    }
    const implicitPresence=analysis.module==='presence' && !['followup','correction'].includes(analysis.intent) ? analysis.intent : null;
    if (analysis.module==='presence' && analysis.intent==='correction' && !conversation.drafts.presence)
        return {module:'presence',message:'Nyatakan rekod keberadaan yang hendak dibetulkan. Pindaan kepada rekod guru yang telah disimpan belum tersedia di sini.'};
    const presence = !conversation.drafts.attendance && (implicitPresence || conversation.drafts.presence || /\b(?:guru|cikgu|pentadbir|keberadaan|urusan rasmi)\b/i.test(text)) ?
        interpret(resolved,conversation.drafts.presence,undefined,implicitPresence) : null;
    if (presence) return {presence,id:active?.module==='presence' && /\b(?:guru|cikgu)\s+(?:tersebut|tadi|yang itu)\b/i.test(text) && resolved!==text ? active.references.id : null};
    const attendance = attendanceRequest(resolved,conversation.drafts.attendance);
    if (attendance) return {attendance};
    if (analysis.module==='attendance' && analysis.intent!=='query') return {module:'attendance',message:'Nyatakan kelas, tarikh dan murid yang hadir atau tidak hadir untuk rekod kehadiran.'};
    if (operationalInstruction.test(text)) return {message:'Arahan ini belum disokong atau butirannya belum jelas. Nyatakan tindakan dan modul yang dimaksudkan.'};
    return null;
}

form.addEventListener('submit', async event => {
    const original = input.value.trim();
    const text = expandDateWords(original);
    if (!text) return;
    if (/^(?:reset|mula semula|topik baru|topik baharu)[.!]?$/i.test(text)) {
        if (conversation.busy || conversation.pending?.saving) return;
        conversation.pending?.cancel();
        conversation.drafts.announcement?.cancel?.();
        for (const module of Object.keys(conversation.drafts)) conversation.setDraft(module,null);
        conversation.reset();
        return;
    }
    const expired=conversation.expire();
    if (/\b(?:peribadi|rahsia|sulit|kata laluan|password|alamat rumah|kad pengenalan|tarikh lahir|student id|id murid)\b/i.test(text)) return;
    const cancel = /^(?:batal(?:kan)?|cancel)[.!]?$/i.test(text);
    const blocked = conversation.busy || conversation.pending || (cancel && Object.values(conversation.drafts).some(Boolean));
    const expiredDateReply = expired && !isSchoolCalendarQuery(text) && text.length<=32 &&
        (/^(?:tahun\s+)?\d{4}[.!]?$/i.test(text) || partialDate.test(text) || dateRange(text)?.start);
    const route = blocked ? {} : expiredDateReply ?
        {message:'Permintaan sebelumnya tamat tempoh. Nyatakan semula tindakan bersama tarikhnya.'} : routeAction(text);
    if (!route) return;
    const {kind,announced,attendance,message} = route;
    const result = route.presence;
    form.dataset.routedModule=route.module || (announced?'announcement':attendance?'attendance':result || route.presenceRecord?'presence':'knowledge');
    event.preventDefault();
    event.stopImmediatePropagation();
    const suggestions = document.querySelector('.suggested-questions');
    if (suggestions) suggestions.hidden = true;
    bubble(original, 'user');
    input.value = '';
    if (conversation.busy) bubble('Semakan masih berjalan. Cuba lagi selepas selesai.');
    else if (conversation.pending && !cancel) bubble('Gunakan Sahkan dan Simpan atau Batal pada kad pengesahan.');
    else if (cancel && conversation.pending?.saving) bubble('Rekod sedang disimpan.');
    else if (cancel) {
        if (conversation.pending) conversation.pending.cancel();
        else if (conversation.drafts.announcement?.cancel) {
            conversation.drafts.announcement.cancel();
            bubble('Draf pengumuman dibatalkan.');
        }
        else bubble('Tindakan dibatalkan.');
        for (const module of Object.keys(conversation.drafts)) conversation.setDraft(module,null);
    } else if (announced) {
        if (conversation.drafts.announcement?.read && kind === 'create') bubble('Selesaikan atau batalkan draf pengumuman yang sedang dibuka sebelum memulakan draf lain.');
        else routeAnnouncement(route.actionText || text, kind);
    } else if (message) {
        if (!conversation.drafts.announcement) conversation.reset();
        bubble(message);
    } else if (route.presenceRecord) {
        try {
            const record = read().find(row=>row.id===route.presenceRecord);
            conversation.remember('presence','query',record || {});
            bubble(record ? record.name+' · '+reasonLabel(record)+' · '+period(record) : 'Rekod guru tersebut tidak lagi tersedia.');
        } catch {
            conversation.reset();
            bubble('Rekod demo tidak dapat dibaca daripada storan pelayar.');
        }
    } else if (conversation.drafts.announcement && (result?.confirm || attendance?.write || result?.draft)) {
        bubble('Selesaikan atau batalkan draf pengumuman sebelum memulakan tindakan lain.');
    } else if (attendance) {
        conversation.setDraft('attendance',attendance.draft || null);
        conversation.busy = true;
        try {
            if (attendance.write) {
                const prepared = await prepareAttendance(attendance.write);
                if (!prepared.incomplete) conversation.setDraft('attendance',null);
                if (prepared.message) bubble(prepared.message);
                else showConfirmation(prepared,'attendance');
            } else if (attendance.search) {
                const {classes,start,end} = attendance.search;
                conversation.remember('attendance','query',{selection:classes.length===1 && start===end ? {...classes[0],date:start}:null});
                bubble(await attendanceAnswer(attendance.search));
            }
            else bubble(attendance.message);
        } catch {
            conversation.setDraft('attendance',null);
            bubble('Rekod kehadiran demo tidak dapat dibaca daripada storan pelayar.');
        } finally {
            conversation.busy = false;
        }
    } else if (result.confirm) {
        conversation.setDraft('presence',null);
        showConfirmation(presenceConfirmation(result.confirm),'presence');
    } else if (result.search) {
        conversation.setDraft('presence',null);
        try { bubble(answerSearch(result.search,route.id)); }
        catch { bubble('Rekod demo tidak dapat dibaca daripada storan pelayar.'); }
    } else {
        if ('draft' in result) conversation.setDraft('presence',result.draft,{field:result.field,partial:result.partial});
        bubble(result.message);
    }
    scroll();
}, { capture: true });
