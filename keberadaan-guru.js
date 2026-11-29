(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const form = byId('presence-form');
    const name = byId('teacher-name');
    const reason = byId('teacher-reason');
    const other = byId('other-reason');
    const start = byId('date-start');
    const end = byId('date-end');
    const date = byId('review-date');
    const category = byId('teacher-category');
    const categoryFilter = byId('review-category');
    const teacherCategories = new Set([...category.options].map(option => option.value).filter(Boolean));
    const results = byId('presence-results');
    const storageKey = 'skawad-presence-demo-v3';
    const otherOptions = new Set([...other.options].map(option => option.value).filter(Boolean));
    const day = 86400000;
    const reasons = new Set([...reason.options].map(option => option.value).filter(Boolean));
    const displayDate = new Intl.DateTimeFormat('ms-MY', { dateStyle: 'medium', timeZone: 'UTC' });
    const todayParts = new Intl.DateTimeFormat('en-GB', {
        year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kuala_Lumpur'
    }).formatToParts();
    const today = ['year', 'month', 'day'].map(type => todayParts.find(part => part.type === type).value).join('-');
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

    function announce(message) {
        byId('presence-message').textContent = message;
    }

    function updateReason() {
        const needed = reason.value === 'Lain-lain';
        byId('other-reason-label').hidden = !needed;
        other.required = needed;
        other.disabled = !needed;
        other.setCustomValidity('');
    }

    function updateDays() {
        end.min = start.value;
        const duration = days(start.value, end.value);
        end.setCustomValidity(start.value && end.value && !duration ? 'Tarikh tamat mestilah pada atau selepas tarikh mula.' : '');
        byId('presence-duration').value = duration ? duration + ' hari kalendar' : '—';
    }

    function resetForm() {
        form.reset();
        start.value = today;
        end.value = today;
        updateReason();
        updateDays();
    }

    function make(tag, text) {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        return element;
    }

    function render() {
        const total = byId('presence-total');
        results.replaceChildren();
        try {
            const recordsOnDate = read().filter(record => Number.isFinite(parse(date.value)) &&
                record.start <= date.value && date.value <= record.end)
                .sort((a, b) => a.name.localeCompare(b.name, 'ms-MY'));
            const matches = recordsOnDate.filter(record => !categoryFilter.value || record.category === categoryFilter.value);
            const countTeachers = records => new Set(records.map(record => nameKey(record.name))).size;
            const categories = [...teacherCategories].map(label => make('li',
                label + ': ' + countTeachers(recordsOnDate.filter(record => record.category === label))));
            const uncategorised = countTeachers(recordsOnDate.filter(record => !record.category));
            if (uncategorised) categories.push(make('li', 'Belum dikategorikan: ' + uncategorised));
            byId('presence-category-totals').replaceChildren(...categories);
            total.textContent = 'Jumlah guru: ' + new Set(matches.map(record => nameKey(record.name))).size;
            if (!matches.length) results.append(make('li', 'Tiada rekod untuk tarikh ini.'));
            for (const record of matches) {
                const row = make('li');
                const details = make('dl');
                const duration = days(record.start, record.end) + ' hari · ' + displayDate.format(parse(record.start)) +
                    (record.start === record.end ? '' : ' hingga ' + displayDate.format(parse(record.end)));
                for (const [label, value] of [
                    ['Nama Guru', record.name],
                    ['Kategori Guru', record.category || 'Belum dikategorikan'],
                    ['Sebab', record.reason === 'Lain-lain' ? record.reason + ': ' + record.detail : record.reason],
                    ['Tempoh', duration]
                ]) {
                    const item = make('div');
                    item.append(make('dt', label), make('dd', value));
                    details.append(item);
                }
                row.append(details);
                results.append(row);
            }
        } catch {
            byId('presence-category-totals').replaceChildren();
            total.textContent = 'Rekod demo tidak dapat dibaca daripada storan pelayar.';
        }
    }

    reason.addEventListener('change', updateReason);
    name.addEventListener('input', () => name.setCustomValidity(''));
    start.addEventListener('change', () => {
        if (!end.value || end.value < start.value) end.value = start.value;
        updateDays();
    });
    end.addEventListener('input', updateDays);
    date.addEventListener('input', render);
    categoryFilter.addEventListener('change', render);
    form.addEventListener('submit', event => {
        event.preventDefault();
        name.setCustomValidity(name.value.trim() ? '' : 'Masukkan nama guru rekaan.');
        updateDays();
        if (!form.reportValidity()) return;
        try {
            if (!teacherCategories.has(category.value)) return;
            const record = { id: crypto.randomUUID(), name: name.value.trim(), category: category.value,
                reason: reason.value, detail: other.required ? other.value : '', start: start.value, end: end.value };
            if (!valid(record)) return;
            save([...read(), record]);
            announce('Rekod demo disimpan.');
            if (!(record.start <= date.value && date.value <= record.end)) date.value = record.start;
            if (categoryFilter.value && categoryFilter.value !== record.category) categoryFilter.value = '';
            resetForm();
            render();
        } catch {
            announce('Rekod tidak dapat disimpan. Semak storan pelayar.');
        }
    });
    window.addEventListener('storage', event => { if (event.key === storageKey || event.key === null) render(); });
    date.value = today;
    resetForm();
    render();
})();
