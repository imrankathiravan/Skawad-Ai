const vocabulary = {
    bila: 'bile bla bilaa when bilakah', tarikh: 'tarkh tariah date dates',
    sekolah: 'skolah sklh school schools schooling persekolahan persekolah sekola bersekolah',
    mula: 'mule bermula bermulanya bermule bermul bermulah permulaan bukak buka dibuka dibukak pembukaan start starts starting begin begins beginning reopen reopens reopening opens open commence commencement',
    sesi: 'session sessions', penggal: 'term semester', kumpulan: 'group kumpuln',
    cuti: 'holiday holidays break vacation coti cuty bercuti', lokasi: 'location venue tempat where',
    yuran: 'fee fees cost bayaran', bengkel: 'workshop workshops',
    latihan: 'practice training', kelab: 'club clubs', panduan: 'guide manual',
    peraturan: 'rules regulations tatacara prosedur procedure polisi policy pekeliling circular',
    aktiviti: 'activity activities program programme', pertengahan: 'midyear',
    guru: 'teacher teachers cikgu cg', bertugas: 'bertgas betugas petugas duty',
    kod: 'code', jenis: 'type category kategori', gred: 'grade',
    parlimen: 'parliament parliamentary',
    pagi: 'morning pg', petang: 'afternoon ptg', elektrik: 'electricity', air: 'water',
    bekalan: 'bekal pembekal membekalkan supplies supplier supply',
    asrama: 'hostel dormitory', kelas: 'classes class',
    tahun: 'year', jumlah: 'bilangan count total headcount', beroperasi: 'operate operated operating operasi',
    lencana: 'logo crest emblem lambang', warna: 'colour color', merah: 'red', hijau: 'green',
    maksud: 'makna maksudnya represent represents means melambangkan',
    siapa: 'siapakah sape sapa sapakah who', biru: 'blue',
    visi: 'vision', moto: 'motto', bantuan: 'aid', bandar: 'urban',
    bulan: 'month months bln', mesyuarat: 'meeting meetings', kurikulum: 'curriculum',
    teknik: 'skills', belajar: 'study', berapa: 'brp brapa berapakah brapakah',
    besar: 'besr', mantan: 'bekas former', baharu: 'baru new',
    pentadbiran: 'administration administrative pentadbran pentadbir',
    penolong: 'pnolong penolng', kanan: 'kanann',
    alamat: 'address alamt', daerah: 'district', negeri: 'state',
    berada: 'terletak situated located',
};
const aliases = new Map(Object.entries(vocabulary).flatMap(([canonical, variants]) =>
    [canonical, ...variants.split(' ')].map(variant => [variant, canonical])));
const stop = new Set('apa apakah bila tarikh berapa siapa pukul jam waktu masa time hour lokasi yuran di ke yg yang untuk dan tentang dari pada sekolah skawad selangor klang ada ni tu tak nak tau tahu tanya ye ya wey pls please boleh saya sy nak je dong guys kpd kepada how what which who is the does do about and a in on of for will i can may it me first next any have has did receive covers serves reported listed according termasuk ada kepada bawah manakah mana mengikut dicatatkan direkodkan dikategorikan dinyatakan institusi tersebut ini kita adakah dalam bawah beritahu tahu mengikut disebut jadualkan dijadualkan ditandakan marked antara atau bermaksud maksud classified state constituency official rasmi recorded many indicate marked  எப்போது என்ன எங்கே பள்ளி'.split(/ +/));
const tokens = text => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) || [];

export function nearToken(a, b) {
    if (a === b) return true;
    if (!/^[a-z]{4,}$/u.test(a) || !/^[a-z]{4,}$/u.test(b) || Math.abs(a.length - b.length) > 1) return false;
    if (a.length === b.length) {
        const differences = [...a].map((value, i) => value === b[i] ? -1 : i).filter(i => i >= 0);
        return differences.length === 1 || (differences.length === 2 && differences[1] === differences[0] + 1 &&
            a[differences[0]] === b[differences[1]] && a[differences[1]] === b[differences[0]]);
    }
    const [shorter, longer] = a.length < b.length ? [a,b] : [b,a];
    const index = [...shorter].findIndex((value, i) => value !== longer[i]);
    return index < 0 || shorter.slice(index) === longer.slice(index + 1);
}

export function normalizeQuestion(text) {
    const normalized = text.normalize('NFKC').toLowerCase()
        .replace(/\b(?:back to school|first day (?:of|at) school|hari pertama bersekolah|kembali ke sekolah)\b/g, 'mula sekolah')
        .replace(/\b(?:first|one|1st) term\b/g,'penggal 1')
        .replace(/\b(?:second|two|2nd) term\b/g,'penggal 2')
        .replace(/\bhari pertama penggal\b/g,'mula penggal')
        .replace(/\b(?:how many|number of)\s+(?=(?:school\s+)?teachers?\b)/g,'jumlah ')
        .replace(/\b(?:di|kat|dekat)\s*mana(?:kah)?\b/g, 'lokasi')
        .replace(/\b(?:mid[- ]?year|pertengahan sekolah|tengah tahun)\b/g, 'pertengahan tahun')
        .replace(/\byear[- ]end\b/g, 'akhir tahun');
    const phrases = normalized
        .replace(/\b(?:pk|gpk)\s*1\b/g, 'penolong kanan pentadbiran')
        .replace(/\b(?:pk|gpk|assistant head\s?teacher|deputy head\s?teacher|assistant principal|vice principal)\b/g,'penolong kanan')
        .replace(/\b(?:gurubesar|headteacher|head teacher|headmistress|headmaster|school principal|principal|headship|gb|pengetua sekolah rendah|cikgu besar)\b/g, 'guru besar')
        .replace(/\b(?:hal ehwal murid|student affairs)\b/g,'hem')
        .replace(/\b(?:pendidikan khas|special education)\b/g,'ppki')
        .replace(/\b(?:kokurikulum|koko|ko kurikulum|co curriculum|co curricular)\b/g,'kokurikulum')
        .replace(/\bguru besar lama\b/g, 'mantan guru besar')
        .replace(/\b(?:district education office|pejabat pendidikan daerah)\b/g, 'ppd')
        .replace(/\b(?:state constituency|dewan undangan negeri)\b/g, 'dun')
        .replace(/\b(?:cogan kata|kata cogan)\b/g, 'moto')
        .replace(/\b(?:kategori lokasi|kategori kawasan|classified urban or rural|dikategorikan sebagai bandar atau luar bandar)\b/g, 'klasifikasi lokasi')
        .replace(/^masa sesi (?=20\d{2}\b)/,'sesi ')
        .replace(/\b(?:kod pengenalan|identifier code) sekolah\b/g,'kod sekolah')
        .replace(/\bidentifier code\b/g,'kod')
        .replace(/\bkod pengenalan sekolah\b/g,'kod sekolah');
    let result = tokens(phrases).map(word => {
        if (aliases.has(word)) return aliases.get(word);
        if (word.length < 5) return word;
        const candidates = new Set();
        for (const [variant, canonical] of aliases) {
            if (word[0] === variant[0] && nearToken(word, variant)) candidates.add(canonical);
        }
        return candidates.size === 1 ? candidates.values().next().value : word;
    }).join(' ').replace(/\bpenggal (?:pertama|satu|first|one)\b/g,'penggal 1')
        .replace(/\bpenggal (?:kedua|dua|second|two)\b/g,'penggal 2');
    if (/\bguru\b/.test(result) && /\b(?:berapa|jumlah|seramai|headcount)\b/.test(result) &&
        !/\b(?:besar|kanan|bertugas|kelas|sesi|pagi|petang|absen|hadir|kehadiran|gaji|umur)\b/.test(result)) {
        result=result.replace(/\b(?:berapa|seramai|ramai|orang|keseluruhan|semuanya|headcount)\b/g,' ')
            .replace(/\s+/g,' ').trim();
        if (!/\bjumlah\b/.test(result)) result='jumlah '+result;
    }
    if (/\bguru besar\b/.test(result) && !/\b(?:alamat|lokasi|gaji|umur|telefon|jawatan lain|tugas|kelayakan)\b/.test(result)) {
        if (/\b(?:terdahulu|sebelum ini|sebelum yang baharu|previously served|dahulu)\b/.test(result)) result+=' mantan';
        result=result.replace(/\b(?:yang memegang jawatan|yang jadi|is there|in the|post today|previously served as|served as|status jawatan|yet|buat masa ini|terdahulu|sebelum ini|sebelum yang baharu)\b/g,' ')
            .replace(/\s+/g,' ').trim();
    }
    if (/\bguru bertugas\b/.test(result) && /\b(?:masa|pukul|waktu|jam)\b/.test(result)) {
        result=result.replace(/\b(?:kena|perlu) (?:hadir|lapor diri)\b/g,' ').replace(/\s+/g,' ').trim();
    }
    return result;
}

export function keywords(text) {
    const phrases = text.toLowerCase().replace(/\b(?:district education office|pejabat pendidikan daerah)\b/g, 'ppd')
        .replace(/\b(?:state constituency|dewan undangan negeri)\b/g, 'dun').replace(/\bcogan kata\b/g, 'moto')
        .replace(/\bdikategorikan\b/g, 'klasifikasi');
    return [...new Set(tokens(phrases).map(term => aliases.get(term) || term)
        .filter(term => term.length >= 2 && !stop.has(term) && !/^(?:at|dah|our|dekat|punya|nama|name|sekarang|terkini|current|currently|now|dulu|dahulu|sebelum|previously|historical|held)$/.test(term)))];
}

export function searchTerms(terms) {
    const set = new Set(terms);
    for (const [variant, canonical] of aliases) if (set.has(canonical)) set.add(variant);
    return [...set].map(term => '"' + term + '"').join(' OR ');
}

export function followUp(question, previous, intent) {
    if (!previous?.question || !previous.documentId) return null;
    const normalized = normalizeQuestion(question);
    const group = /^(?:dan )?kumpulan [ab](?: pula)?$/i.test(normalized);
    const year = /^(?:(?:dan|and|untuk) )?(?:tahun )?(20\d{2})(?: pula)?$/i.exec(normalized)?.[1];
    const short = /^(?:(?:dan|and) )?(?:berapa (?:lama|hari)|tempoh|how long|how many days|hari terakhir|tarikh akhir|bila tamat|tamat bila|sampai bila|hingga bila|when does it end|end date|(?:pukul|jam|masa) berapa|pukul|waktu|what time|lokasi|where is it|bulan(?: apa)?|(?:bila|tarikh|yuran|siapa|keperluan|bawa))(?: (?:tu|itu|ni|pula|ya|ye|sahaja))*$/i.test(normalized) ||
        /^(?:how many days (?:is it|does it last)|what is (?:the venue|the location|the fee))$/i.test(question.trim().replace(/[?!.]+$/, ''));
    return group || year || (short && intent !== 'general') ? { ...previous, groupFollowUp: group, year } : null;
}
