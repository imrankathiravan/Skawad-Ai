const polite = '(?:(?:tolong|sila|boleh(?: tolong)?)\\s+)*';
const request = new RegExp('^'+polite+'(?:rekod(?:kan)?|catat(?:kan)?|masukkan|jadualkan|atur(?:kan)?|adakan|buat(?:kan)?|sediakan|cipta|terbitkan|tulis|karang|hantar(?:kan)?|tambah(?:kan)?|simpan|daftar(?:kan)?|maklumkan|ingatkan|sampaikan|umumkan|tandakan)\\b','i');
const correction = new RegExp('^'+polite+'(?:tukar|ubah|betul(?:kan)?|kemas kini|pinda|ganti|alih(?:kan)?)\\b','i');
const query = /^(?:apa(?:kah)?|siapa(?:kah)?|bila(?:kah)?|berapa(?:kah)?|bolehkah saya tahu|adakah|ada|semak|senarai(?:kan)?|tunjuk(?:kan)?|lihat|cari|how|when|what|who|where)\b|\?\s*$/i;
const calendar = /\b(?:takwim|kalendar|calendar|penggal persekolahan|cuti (?:sekolah|umum))\b/i;
const learner = /\b(?:murid|tahun\s*[1-6]\s+(?:amanah|kelas|[ab]\b)|darjah\s*[1-6]\s+(?:amanah|kelas)|kehadiran kelas)\b/i;
const status = /\b(?:kehadiran|hadir|ponteng)\b/i;
const reason = /\b(?:cuti sakit|cuti rehat khas|cuti kuarantin|cuti|mc|crk|kuarantin|urusan rasmi|aktiviti sekolah)\b/i;
const presence = /\b(?:keberadaan|ketidakhadiran|(?:tidak|tak) hadir|(?:yang|guru) tiada)\b/i;
const teacher = /\b(?:cikgu|guru|pentadbir)\b/i;
const self = /\b(?:saya|aku)\b/i;
const category = /\b(?:sesi pagi|sesi petang|pentadbir)\b/i;
const date = /\b(?:hari ini|esok|lusa|\d{1,2}\s+\p{L}+|\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2})\b/iu;
const announcement = /\b(?:pengumuman|makluman|peringatan|notis|mesyuarat|perjumpaan|arahan)\b/i;
const bulletinLead = /^(?:makluman|peringatan|notis|pengumuman)\b/i;
const words={sy:'saya',saye:'saya',cikgub:'cikgu',cgu:'cikgu',cg:'cikgu',ptg:'petang',pg:'pagi',esk:'esok',isok:'esok',skit:'sakit',ckgu:'cikgu',sakitt:'sakit',smua:'semua',hdir:'hadir'};

export function normalizeOperational(text) {
    return text.normalize('NFKC')
        .replace(/\b(hari|hri)\s+ni\b/gi,'hari ini')
        .replace(/\b(?:x|tak|tidak)\s+(?:dtg|datang)\b/gi,'tidak hadir')
        .replace(/\b(?:sesi)\s+ptng\b/gi,'sesi petang')
        .replace(/\b(?:semuanya hadir selain|semuanya hadir kecuali|semua hadir selain)\b/gi,'semua hadir kecuali')
        .replace(/\b(?:semua murid datang|semua datang|hadir lengkap)\b/gi,'semua murid hadir')
        .replace(/\b[\p{L}]+\b/gu,word=>words[word.toLowerCase()] || word);
}

export function classifyIntent(input, pendingModule=null) {
    const text=normalizeOperational(input).trim();
    const isRequest=request.test(text);
    const isCorrection=correction.test(text);
    const isQuestion=!isRequest && !isCorrection && query.test(text);
    const asksForChange=isRequest || isCorrection;
    const explicitNotice=/^(?:(?:tolong|sila)\s+)*(?:maklumkan|ingatkan|sampaikan|(?:buat(?:kan)?|sediakan|tulis|cipta|terbitkan)\s+(?:satu\s+)?pengumuman)\b/i.test(text);
    const officialMutation=asksForChange && calendar.test(text) && !explicitNotice;
    const pupilScope=learner.test(text);
    const tableQuery=pupilScope && status.test(text);
    const teacherNotice=isQuestion && announcement.test(text) && /\bpengumuman\b/i.test(text);
    const teacherRead=isQuestion && (presence.test(text) || reason.test(text) && teacher.test(text));
    const teacherSubject=teacher.test(text) || self.test(text) || category.test(text);
    const absenceStatement=teacherSubject && (reason.test(text) || presence.test(text));
    const meetingNotice=announcement.test(text) && (isRequest || isCorrection ||
        !isQuestion && (/^(?:mesyuarat|perjumpaan)\b/i.test(text) && (date.test(text) || /\b(?:ditunda|ditangguhkan|dibatalkan)\b/i.test(text)) || bulletinLead.test(text)));
    let module='knowledge';
    if (officialMutation) module='calendar';
    else if (teacherNotice || explicitNotice || meetingNotice && (bulletinLead.test(text) || !absenceStatement) && !tableQuery) module='announcement';
    else if (tableQuery && absenceStatement && self.test(text) && !isQuestion) return {module:'clarify',intent:'ambiguous',text};
    else if (tableQuery) module='attendance';
    else if (calendar.test(text) && isQuestion && !presence.test(text)) module='calendar';
    else if (teacherRead || absenceStatement && !isQuestion || isRequest && /\bkeberadaan guru\b/i.test(text)) module='presence';
    else if (pupilScope && asksForChange) module='attendance';
    else if (pendingModule && !isQuestion && !asksForChange) return {module:pendingModule,intent:'followup',text};
    const intent=isQuestion?'query':isCorrection?'correction':isRequest?'request':'declare';
    return {module,intent,text};
}

