const announcementNotifications = (() => {
    const publishedKey = "skawad-published-announcements-v1";
    const readKey = "skawad-read-announcements-v1";
    const normalize = value => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
    const isoDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
    const valid = item => item && [item.title, item.date, item.message].every(value => typeof value === "string");
    const allowed = /\.(?:png|jpe?g|webp|pdf|docx?|xlsx?|pptx?|txt)$/i;

    function load(key) {
        try {
            const value = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(value) ? value : [];
        } catch { return []; }
    }

    function published(base) {
        return [...base, ...load(publishedKey).filter(item => valid(item) && typeof item.id === "string" &&
            typeof item.publishedAt === "string" && Number.isFinite(Date.parse(item.publishedAt))).map(item => ({
            id: item.id, title: item.title, date: item.date, message: item.message,
            attachments: Array.isArray(item.attachments) ? item.attachments.filter(name => typeof name === "string" && allowed.test(name)) : [],
            publishedAt: item.publishedAt, revision: typeof item.revision === "string" ? item.revision : null, localDemo: true
        }))];
    }

    function groups(items) {
        const grouped = new Map();
        for (const item of items.filter(valid)) {
            const dates = isoDate(item.date) ? { start: item.date, end: item.date } : schoolDateRange(item.date);
            const period = dates ? dates.start + "/" + dates.end : normalize(item.date);
            const message = normalize(item.message);
            const key = JSON.stringify(item.localDemo ? (item.revision ? ["local", item.id, item.revision] : ["local", item.id]) : [
                period, item.eventId || null, item.eventId ? null : normalize(item.title), item.eventId ? null : message
            ]);
            const group = grouped.get(key) || { id: key, dates, records: [], latest: item.publishedAt || dates?.start || "" };
            if (!group.records.some(record => normalize(record.message) === message)) group.records.push(item);
            grouped.set(key, group);
        }
        return [...grouped.values()].sort((a, b) => b.latest.localeCompare(a.latest));
    }

    const read = () => new Set(load(readKey).filter(value => typeof value === "string"));
    function markRead(id) {
        const seen = read();
        seen.add(id);
        try { localStorage.setItem(readKey, JSON.stringify([...seen])); } catch {}
    }
    function attachmentStore(mode, action) {
        return new Promise((resolve, reject) => {
            const opening = indexedDB.open("skawad-announcement-attachments", 1);
            opening.onupgradeneeded = () => opening.result.createObjectStore("files");
            opening.onerror = () => reject(opening.error);
            opening.onsuccess = () => {
                const db = opening.result;
                const transaction = db.transaction("files", mode);
                const request = action(transaction.objectStore("files"));
                transaction.oncomplete = () => { db.close(); resolve(request.result); };
                transaction.onabort = () => { db.close(); reject(transaction.error); };
            };
        });
    }
    async function publish(item, files = []) {
        if (!valid(item) || typeof item.id !== "string" || !Number.isFinite(Date.parse(item.publishedAt)))
            throw Error("Pengumuman tidak sah.");
        files = [...files];
        if (files.length > 3 || files.some(file => !allowed.test(file.name) || !file.size || file.size > 5 * 1024 * 1024))
            throw Error("Pilih maksimum tiga fail gambar, PDF atau dokumen, sehingga 5 MB setiap fail.");
        if (files.length) await attachmentStore("readwrite", store => store.put(files, item.id));
        try {
            localStorage.setItem(publishedKey, JSON.stringify([{id:item.id,title:item.title,date:item.date,message:item.message,
                publishedAt:item.publishedAt,attachments:files.map(file => file.name)},
                ...load(publishedKey).filter(row => row?.id !== item.id)]));
        } catch (error) {
            if (files.length) await attachmentStore("readwrite", store => store.delete(item.id)).catch(() => {});
            throw error;
        }
    }
    async function attachment(id, index) {
        return (await attachmentStore("readonly", store => store.get(id)))?.[index];
    }
    function revise(original, changes) {
        const rows=load(publishedKey);
        const row=rows.find(item=>item.id===original.id);
        if (!row || row.title!==original.title || row.message!==original.message ||
            row.publishedAt!==original.publishedAt || (row.revision||null)!==(original.revision||null)) {
            throw Error("Pengumuman sudah berubah. Semak pengumuman terkini sebelum mengemas kini.");
        }
        const updated={...row,...changes,revision:crypto.randomUUID()};
        if (!valid(updated) || !Number.isFinite(Date.parse(updated.publishedAt))) throw Error("Pengumuman tidak sah.");
        localStorage.setItem(publishedKey,JSON.stringify([updated,...rows.filter(item=>item.id!==row.id)]));
        return updated;
    }
    return { published, groups, read, markRead, publish, revise, attachment, watches: key => key === publishedKey || key === readKey || key === null };
})();
