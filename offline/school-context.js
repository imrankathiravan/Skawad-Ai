export const school = Object.freeze({
    name: 'SK Kampung Jawa 2',
    shortName: 'SKAWAD',
    district: 'Klang',
    state: 'Selangor',
    country: 'Malaysia',
    group: 'B'
});

const states = /\b(?:Selangor|Johor|Kedah|Kelantan|Melaka|Negeri Sembilan|Pahang|Perak|Perlis|Pulau Pinang|Sabah|Sarawak|Terengganu|Kuala Lumpur|Labuan|Putrajaya)\b/gi;
const district = /\b(?:daerah|PPD|district of)\s+(Klang|Petaling (?:Jaya|Perdana|Utama)|Hulu Langat|Kuala Langat|Kuala Selangor|Gombak|Sepang|Sabak Bernam|Hulu Selangor|Shah Alam)\b/gi;
const namedSchool = /\b(?:SK|Sekolah Kebangsaan)\s+[\p{L}\p{N}][\p{L}\p{N} .'-]{2,60}/gu;
const localSchool = /\b(?:SK|Sekolah Kebangsaan)\s+Kampung Jawa 2\b|\bSKAWAD\b/i;

export function schoolScope(question) {
    const explicit = [...question.matchAll(/\b(?:kumpulan|group)\s*([ab])\b/gi)].map(match => match[1].toUpperCase());
    if (/\b(?:kumpulan|groups?)\s*a\s*(?:\/|dan|and|&|vs\.?)\s*b\b/i.test(question)) explicit.push('A', 'B');
    return { ...school, groups: [...new Set(explicit.length ? explicit : [school.group])], explicitGroup: explicit.length > 0 };
}

export function geographicalScore(scope, heading, excerpt) {
    const sources = [heading, excerpt];
    const applies = (mentioned, local) => !mentioned.length || mentioned.includes(local.toLowerCase());
    const headingStates = [...heading.matchAll(states)].map(match => match[0].toLowerCase());
    const headingDistricts = [...heading.matchAll(district)].map(match => match[1].toLowerCase());
    if (!applies(headingStates, scope.state) || !applies(headingDistricts, scope.district) ||
        ([...heading.matchAll(namedSchool)].length && !localSchool.test(heading))) return -1;
    const districts = sources.flatMap(text => [...text.matchAll(district)].map(match => match[1].toLowerCase()));
    const mentions = sources.flatMap(text => [...text.matchAll(states)].map(match => match[0].toLowerCase()));
    if (!applies(districts, scope.district) || !applies(mentions, scope.state)) return -1;
    if (sources.some(text => [...text.matchAll(namedSchool)].length)) {
        if (!sources.some(text => localSchool.test(text))) return -1;
    }
    return (sources.some(text => localSchool.test(text)) ? 3 : 0) + (districts.length ? 2 : 0) + (mentions.length ? 1 : 0);
}

export const documentMatchesGroup = (scope, text) => {
    const groups = [...text.matchAll(/\b(?:kumpulan|group)\s*([ab])\b/gi)];
    return !groups.length || groups.every(match => scope.groups.includes(match[1].toUpperCase()));
};
