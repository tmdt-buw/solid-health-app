import {
  createSolidDataset, createThing, getDatetime, getLiteral, getSolidDataset, getThingAll,
  saveSolidDatasetAt, setDatetime, setDecimal, setThing,
} from '@inrupt/solid-client';

const ns = 'http://example.org/health#';
type Point = { timestamp: string; value: number };

export async function saveFitDataToPod(fetcher: typeof fetch, podBaseUrl: string, filename: string, predicate: string, data: Point[]) {
  const cutoff = Date.now() - 90 * 86400000;
  const incoming = new Map<number, number>();
  for (const point of data) {
    const time = Date.parse(point.timestamp);
    if (time >= cutoff && Number.isFinite(point.value)) incoming.set(time, point.value);
  }
  if (!incoming.size) return;
  const url = new URL('health/' + filename, podBaseUrl).href;
  for (let attempt = 0; attempt < 3; attempt++) {
    let dataset = createSolidDataset();
    let exists = true, etag: string | null = null;
    try {
      dataset = await getSolidDataset(url, { fetch: async (target, init) => {
        const response = await fetcher(target, { ...init, redirect: 'error', cache: 'no-store' });
        etag = response.headers.get('etag');
        return response;
      } });
    } catch (error) {
      if ((error as {statusCode?: number}).statusCode !== 404) throw error;
      exists = false;
    }
    const byTime = new Map<number, ReturnType<typeof getThingAll>[number]>();
    for (const entry of getThingAll(dataset)) {
      const time = getDatetime(entry, ns + 'date');
      if (time && getLiteral(entry, ns + predicate)) byTime.set(time.getTime(), entry);
    }
    let changed = false;
    for (const [time, value] of Array.from(incoming.entries())) {
      const previous = byTime.get(time);
      if (previous && Number(getLiteral(previous, ns + predicate)?.value) === value) continue;
      const entry = previous ?? setDatetime(createThing({ url: url + '#t' + time }), ns + 'date', new Date(time));
      dataset = setThing(dataset, setDecimal(entry, ns + predicate, value));
      changed = true;
    }
    if (!changed) return;
    if (exists && (!etag || !/^"[^"\r\n]+"$/.test(etag))) throw Error('Cannot safely update the Pod file without a revision.');
    try {
      await saveSolidDatasetAt(url, dataset, { fetch: (target, init) => {
        const headers = new Headers(init?.headers);
        headers.set(exists ? 'If-Match' : 'If-None-Match', exists ? etag! : '*');
        return fetcher(target, { ...init, headers, redirect: 'error', cache: 'no-store' });
      } });
      return;
    } catch (error) {
      if (![409, 412].includes((error as {statusCode?: number}).statusCode ?? 0) || attempt === 2) throw error;
    }
  }
}
