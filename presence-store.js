const teacherCategories = new Set(['Guru Sesi Pagi', 'Guru Sesi Petang', 'Pentadbir']);
const storageKey = 'skawad-presence-demo-v3';
const otherOptions = new Set(['Urusan jadual', 'Tugasan dalaman', 'Urusan lain']);
const day = 86400000;
const reasons = new Set(['Aktiviti Sekolah', 'Cuti Sakit', 'Cuti Rehat Khas', 'Urusan Rasmi', 'Cuti Kuarantin', 'Lain-lain']);
const displayDate = new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeZone: 'UTC' });
const malaysiaDate = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kuala_Lumpur'
});
const malaysiaToday = () => {
    const parts = malaysiaDate.formatToParts();
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
};
const toIso = time => new Date(time).toISOString().slice(0, 10);
const parse = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return NaN;
    const time = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(time) && toIso(time) === value ? time : NaN;
};
const days = (first, last) => {
    const difference = (parse(last) - parse(first)) / day;
    return difference >= 0 ? difference + 1 : 0;
};
const nameKey = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ms-MY');

function valid(record) {
    return record && typeof record.id === 'string' && typeof record.name === 'string' &&
        record.name.trim() && record.name.length <= 100 && reasons.has(record.reason) &&
        (record.category == null || teacherCategories.has(record.category)) &&
        (record.reason === 'Lain-lain' ? otherOptions.has(record.detail) : record.detail === '') &&
        days(record.start, record.end);
}

function read() {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) {
        const records = migrate();
        save(records);
        return records;
    }
    const records = JSON.parse(saved);
    if (!Array.isArray(records) || !records.every(valid) || new Set(records.map(record => record.id)).size !== records.length) {
        throw new Error('Invalid demo storage');
    }
    return records;
}

function migrate() {
    const old = localStorage.getItem('skawad-presence-demo-v2');
    const original = localStorage.getItem('skawad-presence-demo-v1');
    const today = malaysiaToday();
    if (old === null && original === null) return [
        { id:'demo-1', name:'Cikgu Rekaan A', reason:'Aktiviti Sekolah', detail:'', start:today, end:today },
        { id:'demo-2', name:'Cikgu Rekaan B', reason:'Urusan Rasmi', detail:'',
            start:toIso(parse(today) - day), end:toIso(parse(today) + day) }
    ];
    const legacyNames = new Map([['teacher-a', 'Cikgu Rekaan A'], ['teacher-b', 'Cikgu Rekaan B']]);
    const records = new Map();
    const migrateRecord = (record, teacherName) => {
        const migrated = { id:record.id, name:teacherName, reason:record.reason, start:record.start, end:record.end,
            detail:record.reason === 'Lain-lain' ? (otherOptions.has(record.detail) ? record.detail : 'Urusan lain') : '' };
        if (valid(migrated)) records.set(migrated.id, migrated);
    };
    if (original !== null) {
        for (const record of JSON.parse(original)) {
            // When v2 exists, it is authoritative for the old account-owned records.
            if (record && (old === null || ![...legacyNames.values()].includes(record.name))) migrateRecord(record,record.name);
        }
    }
    if (old !== null) {
        for (const record of JSON.parse(old)) if (record) migrateRecord(record,legacyNames.get(record.owner));
    }
    return [...records.values()];
}

function save(records) {
    localStorage.setItem(storageKey, JSON.stringify(records));
}

async function insert(record) {
    if (!valid(record) || !teacherCategories.has(record.category)) throw new Error('Invalid record');
    const write = () => {
        const records = read();
        if (records.some(row => nameKey(row.name) === nameKey(record.name) &&
            ['category', 'reason', 'detail', 'start', 'end'].every(key => row[key] === record[key]))) return false;
        save([...records, record]);
        return true;
    };
    return navigator.locks.request(storageKey, write);
}

export { storageKey, malaysiaToday, day, parse, days, toIso, nameKey, displayDate, teacherCategories, reasons, otherOptions, read, insert };

