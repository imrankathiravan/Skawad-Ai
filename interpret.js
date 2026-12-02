import { malaysiaToday, day, parse, toIso, teacherCategories, reasons, otherOptions } from './presence-store.js';

const months = 'januari februari mac april mei jun julai ogos september oktober november disember'.split(' ');
const abbreviations = {jan:'januari',feb:'februari',mar:'mac',apr:'april',jul:'julai',ogo:'ogos',sep:'september',sept:'september',okt:'oktober',nov:'november',dis:'disember'};
const monthForms = [...months,...Object.keys(abbreviations)].sort((a,b)=>b.length-a.length).join('|');
export const partialDate = new RegExp('\\b(\\d{1,2}\\s+(?:'+monthForms+'))\\b(?!\\.?\\s+\\d{4})','i');
export function expandDateWords(text) {
    const pattern = new RegExp('(\\b\\d{1,2}\\s+)('+Object.keys(abbreviations).join('|')+')\\b\\.?(?=\\s|$|[,;?!])','gi');
    return text.replace(pattern,(_,prefix,month)=>prefix+abbreviations[month.toLowerCase()]);
}
const datePattern = new RegExp('\\b(?:hari ini|esok|lusa|minggu ini|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|\\d{1,2} (?:' + months.join('|') + ') \\d{4})\\b', 'gi');
const categoryPatterns = [/\b(?:guru|sesi)\s+(?:sesi\s+)?pagi\b|^pagi$/i, /\b(?:guru|sesi)\s+(?:sesi\s+)?petang\b|^petang$/i, /\bpentadbir\b/i];
const reasonPatterns = [/\baktiviti sekolah\b/i, /\b(?:cuti sakit|mc)\b/i, /\b(?:cuti rehat khas|crk)\b/i, /\burusan rasmi\b/i, /\b(?:cuti )?kuarantin\b/i, /\blain[ -]lain\b/i];
const find = (text, patterns, values) => [...values].filter((_, index) => patterns[index].test(text));
const pad = number => String(number).padStart(2, '0');

function dateValue(value, current) {
    const relative = ['hari ini', 'esok', 'lusa'].indexOf(value);
    if (relative >= 0) return toIso(parse(current) + relative * day);
    if (value.includes(' ')) {
        const [d, month, y] = value.split(' ');
        return y + '-' + pad(months.indexOf(month) + 1) + '-' + pad(d);
    }
    const parts = value.split(/[/-]/);
    return parts[0].length === 4 ? value : parts[2] + '-' + pad(parts[1]) + '-' + pad(parts[0]);
}

export function dateRange(text, current = malaysiaToday(), query = false) {
    text = expandDateWords(text);
    const matches = [...text.toLowerCase().matchAll(datePattern)];
    if (!matches.length) return null;
    const error = { error: 'Nyatakan tarikh yang jelas, contohnya 2 Disember 2026 atau esok hingga lusa.' };
    if (matches.length > 2 || /\b(?:minggu depan|semalam|kelmarin|bulan ini|tahun ini)\b/i.test(text)) return error;
    if (matches.some(match => match[0] === 'minggu ini')) {
        if (!query || matches.length !== 1) return error;
        const time = parse(current);
        const monday = time - ((new Date(time).getUTCDay() + 6) % 7) * day;
        return { start: toIso(monday), end: toIso(monday + 6 * day) };
    }
    const [start, end = start] = matches.map(match => dateValue(match[0], current));
    if (!Number.isFinite(parse(start)) || !Number.isFinite(parse(end)) || end < start) return error;
    if (matches.length === 2) {
        const separator = text.slice(matches[0].index + matches[0][0].length, matches[1].index);
        if (!/^\s*(?:hingga|sampai|ke|–|-|,?\s*tarikh tamat[: ]*)\s*$/i.test(separator)) return error;
    } else if (/\b(?:hingga|sampai|tarikh tamat|bermula|tarikh mula|dari)\b/i.test(text) ||
        /^\s+atau\b/i.test(text.slice(matches[0].index + matches[0][0].length))) {
        return error;
    }
    return { start, end };
}

const create = /^(?:(?:tolong|sila|boleh(?: tolong)?)\s+)*(?:rekod(?:kan)?|catat(?:kan)?|tambah(?:kan)?|buat|simpan|daftar(?:kan)?)\b/i;
const query = /\b(?:siapa(?:kah)?|berapa(?:kah)?|semak|senarai(?:kan)?|tunjuk(?:kan)?|ada\s+tak)\b/i;
const presence = /\b(?:keberadaan|ketidakhadiran|(?:tidak|tak) hadir|(?:yang|guru) tiada)\b/i;
const people = /\b(?:guru|cikgu|pentadbir)\b/i;
const namePattern = /\b(?:nama(?: guru)?\s*[:=]\s*|cikgu\s+)([\p{L}][\p{L} .’'@/-]*?)(?=\s+(?:kategori|(?:guru\s+)?sesi|sebab|ada\s+(?=urusan rasmi\b)|cuti|mc|crk|urusan rasmi|aktiviti sekolah|lain[ -]lain|tidak hadir|tak hadir|tiada|pada|hari ini|esok|lusa|dari|bermula|tarikh|pentadbir)\b|\s*[,;|\d]|[.!?]?$)/iu;
const missing = {
    name: 'Siapa nama guru rekaan? Gunakan “Nama: Cikgu …”.',
    category: 'Apakah kategorinya: Guru Sesi Pagi, Guru Sesi Petang atau Pentadbir?',
    reason: 'Apakah sebab keberadaan guru? Nyatakan satu sebab daripada pilihan dalam modul Keberadaan Guru.',
    detail: 'Untuk Lain-lain, pilih Urusan jadual, Tugasan dalaman atau Urusan lain.',
    start: 'Bilakah tarikh atau julat keberadaan? Contohnya “esok” atau “2 Disember 2026 hingga 4 Disember 2026”.'
};

export function interpret(text, draft = null, current = malaysiaToday(), actionIntent = null) {
    const categories = find(text, categoryPatterns, teacherCategories);
    const selectedReasons = find(text, reasonPatterns, reasons);
    const continuingSearch = draft?.task==='query' && actionIntent!=='query';
    const date = dateRange(text, current, continuingSearch || actionIntent==='query' || !draft && query.test(text));
    const write = actionIntent==='declare' || actionIntent==='request' || !query.test(text) && create.test(text) && (people.test(text) || presence.test(text)) &&
        (presence.test(text) || selectedReasons.length || /\brekod\b/i.test(text));
    const search = continuingSearch || actionIntent==='query' || query.test(text) && (presence.test(text) || (people.test(text) && (selectedReasons.length || /\btiada\b/i.test(text))) ||
        (selectedReasons.includes('Urusan Rasmi') && date));
    if (!write && !search && !draft) return null;
    const record = { ...(draft?.task!=='query' && (actionIntent==='declare' || !write) ? draft : null) };
    const name = text.split(/(?<=[\p{L}])\.(?=\s|$)|[;\n]/u).map(clause=>clause.match(namePattern)).find(Boolean);
    const problem = (message, field) => {
        if (field) delete record[field];
        return { message, ...(search && !write ? {} : { draft: record }) };
    };
    if (search && !write) {
        if (categories.length > 1) return problem('Kategori mana yang dimaksudkan? Nyatakan satu kategori guru.');
        if (selectedReasons.length > 1) return problem('Sebab mana yang dimaksudkan? Nyatakan satu sebab.');
        const named = name?.[1];
        const filter=continuingSearch ? draft.filter : {
            name: named && !/^(?:tadi|tersebut|yang itu|itu)$/i.test(named) ? named.trim() : undefined,
            category:categories[0],reason:selectedReasons[0],count:/\bberapa(?:kah)?\b/i.test(text)
        };
        if (!date || date.error) {
            const partial = !date?.error ? partialDate.exec(text)?.[1] : null;
            return {message:date?.error || (partial ? 'Tahun berapa untuk tarikh tersebut?' : missing.start),
                draft:{task:'query',filter},field:partial?'year':'date',partial};
        }
        return {search:{...filter,...date}};
    }
    if (name) record.name = /^cikgu\b/i.test(name[1]) || /^nama/i.test(name[0]) ? name[1].trim() : 'Cikgu ' + name[1].trim();
    if (categories.length === 1) record.category = categories[0];
    if (selectedReasons.length === 1) record.reason = selectedReasons[0];
    const details = [...otherOptions].filter(value => text.toLowerCase().includes(value.toLowerCase()));
    if (details.length === 1 && record.reason === 'Lain-lain') record.detail = details[0];
    if (record.reason !== 'Lain-lain') delete record.detail;
    if (date?.error) {
        delete record.end;
        return problem(date.error, 'start');
    }
    if (date) Object.assign(record, date);
    if (categories.length > 1) return problem('Kategori mana yang dimaksudkan? Nyatakan satu kategori guru.', 'category');
    if (selectedReasons.length > 1) {
        delete record.detail;
        return problem('Sebab mana yang dimaksudkan? Nyatakan satu sebab.', 'reason');
    }
    if (record.name?.length > 100) return problem('Nama guru rekaan mesti dalam 100 aksara.', 'name');
    const field = ['name', 'category', 'reason', ...(record.reason === 'Lain-lain' ? ['detail'] : []), 'start']
        .find(key => !record[key]);
    if (field==='start' && partialDate.test(text)) return {...problem('Tahun berapa untuk tarikh tersebut?'),field:'year',partial:partialDate.exec(text)[1]};
    if (field) return {...problem(missing[field]),field};
    return { confirm: { ...record, detail: record.detail || '' } };
}

