import { answerPacket, datesIn } from './composition.js';

const day = 86400000;
const dateHeader = /\b(?:tarikh|dates?|tempoh)\b/i;
const weekHeader = /\b(?:minggu|week)\b/i;
const roleHeader = /\b(?:guru|bertugas|petugas|penyelaras|penanggungjawab|ketua|emcee|pengacara|responsible|assigned|duty staff|aktiviti|acara|program|event)\b/i;
export const scheduleTopic = text => /\b(?:jadual|roster|schedule|bertugas|petugas|duty|giliran)\b/i.test(text);

export function schedulePeriod(question, now) {
    const text = question.trim().replace(/\s+/g, ' ');
    const week = /\b(?:minggu|week)\s*(?:ke[- ]?)?(\d{1,2})\b/i.exec(text);
    const explicitYear = /\b20\d{2}\b/.exec(text)?.[0];
    if (week) return { week: Number(week[1]), year: explicitYear && Number(explicitYear) };
    const dates = datesIn(text);
    if (dates.length === 1) return { start: dates[0].date, end: dates[0].date };
    if (dates.length > 1) return null;
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: 'numeric', day: 'numeric' })
        .formatToParts(now);
    const part = name => Number(local.find(item => item.type === name).value);
    const year = part('year');
    const today = Date.UTC(year, part('month') - 1, part('day'));
    const short = /(?<![\d./-])(\d{1,2})[/-](\d{1,2})(?![\d./-])/.exec(text);
    if (short) return { monthDay: [Number(short[1]), Number(short[2])] };
    if (/\b(?:hari ini|today|esok|tomorrow|semalam|yesterday)\b/i.test(text)) {
        const offset = /\b(?:esok|tomorrow)\b/i.test(text) ? 1 : /\b(?:semalam|yesterday)\b/i.test(text) ? -1 : 0;
        const date = new Date(today + day * offset);
        return { start: date, end: date };
    }
    if (/\b(?:minggu (?:ini|depan|hadapan|lepas|lalu)|(?:this|next|last) week)\b/i.test(text)) {
        const offset = /\b(?:depan|hadapan|next)\b/i.test(text) ? 1 : /\b(?:lepas|lalu|last)\b/i.test(text) ? -1 : 0;
        const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * day + offset * 7 * day;
        return { start: new Date(monday), end: new Date(monday + 6 * day) };
    }
    return null;
}

export function periodOnly(question, now) {
    const text = question.trim().replace(/[?!.]+$/, '').replace(/^(?:pada |untuk |on |for |tarikh )/i, '')
        .replace(/\s+(?:pula|sahaja)$/i, '');
    if (!schedulePeriod(text, now)) return false;
    return /^(?:(?:minggu|week)\s*(?:ke[- ]?)?\d{1,2}(?:\s+20\d{2})?|minggu (?:ini|depan|hadapan|lepas|lalu)|(?:this|next|last) week|hari ini|today|esok|tomorrow|semalam|yesterday|\d{1,2}[/-]\d{1,2})$/i.test(text)
        || datesIn(text).some(date => date.text === text);
}

function matchingPeriod(row, period) {
    if ('week' in period) return row.week === period.week && (!period.year || row.first.date.getUTCFullYear() === period.year);
    if (period.monthDay) {
        for (let value = +row.first.date; value <= +row.last.date; value += day) {
            const item = new Date(value);
            if (item.getUTCDate() === period.monthDay[0] && item.getUTCMonth() + 1 === period.monthDay[1]) return true;
        }
        return false;
    }
    return row.first.date <= period.end && row.last.date >= period.start;
}

export function scheduleRows(doc, period) {
    const matches = [];
    for (const { reference, text } of JSON.parse(doc.approved)) {
        let headers;
        for (const line of text.split(/\r?\n/)) {
            const cells = line.split('|').map(cell => cell.trim());
            if (cells.length > 1 && cells.some(cell => dateHeader.test(cell)) &&
                cells.some(cell => roleHeader.test(cell)) && !datesIn(line).length) {
                headers = cells;
                continue;
            }
            if (!headers || cells.length !== headers.length) continue;
            const dateCell = cells[headers.findIndex(cell => dateHeader.test(cell))] || '';
            const dates = datesIn(dateCell);
            if (!dates.length || dates.length > 2) continue;
            const residual = dates.reduceRight((text, date) => text.slice(0, date.index) +
                text.slice(date.index + date.text.length), dateCell).trim();
            if (/\d/.test(residual) || (dates.length === 1 && /[-–—]|\b(?:hingga|sampai|to)\b/i.test(residual))) continue;
            const [first, second] = dates;
            const last = second || first;
            if (last.date < first.date || last.date - first.date > 31 * day) continue;
            const weekCell = cells[headers.findIndex(cell => weekHeader.test(cell))] || '';
            const week = /^\d{1,2}$/.test(weekCell) ? Number(weekCell) : undefined;
            if (!matchingPeriod({ first, last, week }, period)) continue;
            const roles = headers.flatMap((heading, index) => roleHeader.test(heading) &&
                cells[index] && cells[index].length <= 200 && /\p{L}/u.test(cells[index]) &&
                !/^(?:-|tiada|tidak dinyatakan|tbd|n\/a)$/i.test(cells[index])
                ? [{ heading, value: cells[index] }] : []);
            if (roles.length) matches.push({ ...doc, reference, first, last, week, roles });
        }
    }
    return matches;
}

export function composeSchedule(row, question) {
    const range = +row.first.date === +row.last.date ? row.first.label : row.first.label + ' hingga ' + row.last.label;
    const weekLabel = row.week ? 'Minggu ' + row.week + ' (' + range + ')' : range;
    const explicitRole = row.roles.filter(role => question.toLowerCase().includes(role.heading.toLowerCase()));
    const roles = explicitRole.length ? explicitRole : row.roles;
    const answer = answerPacket(row, 'Jadual bagi ', weekLabel, '.');
    for (const role of roles.slice(0, 4)) {
        answer.paragraphs.push([{ text: role.heading + ': ' }, { text: role.value, bold: true }, { text: '.' }]);
        answer.content += '\n' + role.heading + ': ' + role.value + '.';
    }
    return answer;
}
