import { malaysiaToday, days, parse, nameKey, read, displayDate, teacherCategories, storageKey, insert } from './presence-store.js';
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

    const results = byId('presence-results');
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
        start.value = end.value = malaysiaToday();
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
    form.addEventListener('submit', async event => {
        event.preventDefault();
        name.setCustomValidity(name.value.trim() ? '' : 'Masukkan nama guru rekaan.');
        updateDays();
        if (!form.reportValidity()) return;
        try {
            if (!teacherCategories.has(category.value)) return;
            const record = { id: crypto.randomUUID(), name: name.value.trim(), category: category.value,
                reason: reason.value, detail: other.required ? other.value : '', start: start.value, end: end.value };
            if (!await insert(record)) return announce('Rekod demo yang sama sudah wujud.');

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
    const selectedDate = new URLSearchParams(location.search).get('tarikh');
    date.value = Number.isFinite(parse(selectedDate)) ? selectedDate : malaysiaToday();
    resetForm();
    render();
})();
