import documents from './offline/public-knowledge.js';
import { publishedCalendar, calendarDateLabel, missingCalendarDocument } from './calendar-knowledge.js';

const events=schoolAnnouncementGroups(schoolKnowledge.calendar.events).flatMap(item=>{
    const dates=schoolDateRange(item.date);
    return dates?[{title:item.title,...dates}]:[];
});
const library=publishedCalendar(documents,events);
const status=document.getElementById('calendar-empty');
status.hidden=false;
status.textContent=library.hasDocument ? (library.events.length ? 'Maklumat daripada dokumen Takwim yang diterbitkan.' :
    'Tiada acara yang disenaraikan dalam dokumen Takwim yang diterbitkan.') : missingCalendarDocument;
const list=document.getElementById('calendar-events');
for (const event of library.events) {
    const title=document.createElement('dt');
    const dates=document.createElement('dd');
    title.textContent=event.title;
    dates.textContent=calendarDateLabel(event);
    list.append(title,dates);
}
