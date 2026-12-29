/**
 * Reads Overture Maps (overturemaps.org), open data about places worldwide that may be stored and used commercially:
 * finds a city or area by name, then the businesses inside its borders. Server-only.
 *
 * Overture has no search API. It publishes large Parquet files, so this reads only the parts it needs over HTTP:
 * the catalogue says which files cover the area, and each file's index says which blocks of rows do.
 */
import { parquetMetadataAsync, parquetReadObjects, type AsyncBuffer, type FileMetaData } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { REGION } from "./region";

const CATALOG = "https://stac.overturemaps.org";
const CONCURRENCY = 24;
const TRIES = 3;
/** Larger reads are split up: one connection to the file server is slow, several at once aren't. */
const PIECE_BYTES = 2_000_000;
/** About ten times Berlin. More than this is a country or a large state, which would fill the memory. */
const MAX_ROWS = 4_000_000;
/** Overture's own 0-1 estimate that a place exists. Below this they are often gone, or never were a business. */
const MIN_CONFIDENCE = 0.5;
/** Places that aren't businesses. */
const NOT_BUSINESSES = new Set(["community_and_government", "cultural_and_historic", "geographic_entities"]);

type Box = [west: number, south: number, east: number, north: number];
type Ring = [number, number][];
type Geometry = { type: string; coordinates: unknown };

export type Area = {
  /** "București", "Springfield (US-IL)" */
  name: string;
  /** differs between areas and releases */
  key: string;
  box: Box;
  /** downloads the exact border */
  border: (signal?: AbortSignal) => Promise<Geometry>;
};

export type OpenPlace = {
  name: string;
  phone: string;
  websites: string[];
  socials: string[];
  emails: string[];
  /** from broad to narrow: ["health_care", "outpatient_care_facility", "dental_clinic"] */
  categories: string[];
  street: string | null;
  city: string | null;
  postcode: string | null;
  /** state or province, where addresses use one */
  region: string | null;
  confidence: number;
};

/** Lower case, no accents, words separated by single spaces. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// ── fetching ─────────────────────────────────────────────────────────

/** Fetch that tries again after a dropped connection or a server error: a search is hundreds of small requests. */
async function get(url: string, init: RequestInit): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok || (res.status < 500 && res.status !== 429) || i === TRIES) return res;
      await res.body?.cancel();
    } catch (e) {
      if (init.signal?.aborted || i === TRIES) throw e;
    }
    await new Promise((r) => setTimeout(r, 300 * i));
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await get(url, { signal });
  if (!res.ok) throw new Error(`Overture's catalogue answered ${res.status}. Try again later.`);
  return (await res.json()) as T;
}

export async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

// ── which files ──────────────────────────────────────────────────────

type DataFile = { url: string; size: number; box: Box };
type CatalogLinks = { latest?: string; links: { rel: string; href: string }[] };
type CatalogItem = { bbox: Box; assets: { aws: { href: string; "file:size": number } } };

async function latestRelease(signal?: AbortSignal): Promise<string> {
  const { latest } = await getJson<CatalogLinks>(`${CATALOG}/catalog.json`, signal);
  if (!latest) throw new Error("Overture's catalogue doesn't name a release. Try again later.");
  return latest;
}

async function dataFiles(release: string, type: "places/place" | "divisions/division_area", signal?: AbortSignal): Promise<DataFile[]> {
  const { links } = await getJson<CatalogLinks>(`${CATALOG}/${release}/${type}/collection.json`, signal);
  return Promise.all(
    links
      .filter((l) => l.rel === "item")
      .map(async (l) => {
        const item = await getJson<CatalogItem>(l.href, signal);
        return { url: item.assets.aws.href, size: item.assets.aws["file:size"], box: item.bbox };
      }),
  );
}

// ── Parquet ──────────────────────────────────────────────────────────

type OpenFile = { url: string; file: AsyncBuffer; metadata: FileMetaData };
type Block = OpenFile & { start: number; end: number; stat: (column: string) => { min: unknown; max: unknown } | null };

async function openFile({ url, size }: { url: string; size: number }, signal?: AbortSignal): Promise<OpenFile> {
  const read = async (from: number, to: number) => {
    const res = await get(url, { signal, headers: { Range: `bytes=${from}-${to - 1}` } });
    if (res.status !== 206) throw new Error(`Overture's file server answered ${res.status}. Try again later.`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const file: AsyncBuffer = {
    byteLength: size,
    async slice(from, to = size) {
      const out = new Uint8Array(to - from);
      const starts = Array.from({ length: Math.ceil((to - from) / PIECE_BYTES) }, (_, i) => from + i * PIECE_BYTES);
      await Promise.all(starts.map(async (s) => out.set(await read(s, Math.min(s + PIECE_BYTES, to)), s - from)));
      return out.buffer;
    },
  };
  return { url, file, metadata: await parquetMetadataAsync(file) };
}

/** A file's row groups, with the smallest and largest value each column has in them. */
function blocks(f: OpenFile): Block[] {
  let start = 0;
  return f.metadata.row_groups.map((g) => {
    const block = {
      ...f,
      start,
      end: start + Number(g.num_rows),
      stat: (column: string) => {
        const s = g.columns.find((c) => c.meta_data?.path_in_schema.join(".") === column)?.meta_data?.statistics;
        return s?.min_value === undefined || s.max_value === undefined ? null : { min: s.min_value, max: s.max_value };
      },
    };
    start = block.end;
    return block;
  });
}

const readRows = (b: Pick<OpenFile, "file" | "metadata">, columns: string[], rowStart: number, rowEnd: number) =>
  parquetReadObjects({ file: b.file, metadata: b.metadata, columns, rowStart, rowEnd, compressors });

const overlaps = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function blockBox(b: Block): Box | null {
  const v = [b.stat("bbox.xmin")?.min, b.stat("bbox.ymin")?.min, b.stat("bbox.xmax")?.max, b.stat("bbox.ymax")?.max];
  return v.every((x) => typeof x === "number") ? (v as Box) : null;
}

// ── areas ────────────────────────────────────────────────────────────

export type AreaEntry = {
  name: string;
  /** folded: its own name and what other languages call it */
  names: string[];
  type: string;
  /** "US-TX", "RO-B" */
  region: string | null;
  box: Box;
  source: { url: string; size: number; row: number };
};

type AreaRow = {
  names: { primary: string | null; common: Record<string, string> | null } | null;
  country: string | null;
  subtype: string;
  class: string;
  region: string | null;
  bbox: { xmin: number; ymin: number; xmax: number; ymax: number };
};

async function readAreas(release: string, country: string, signal?: AbortSignal): Promise<AreaEntry[]> {
  const files = await dataFiles(release, "divisions/division_area", signal);
  const out: AreaEntry[] = [];
  const todo: (Block & { size: number })[] = [];
  await Promise.all(
    files.map(async (f) => {
      for (const b of blocks(await openFile(f, signal))) {
        const s = b.stat("country");
        if (!s || (String(s.min) <= country && String(s.max) >= country)) todo.push({ ...b, size: f.size });
      }
    }),
  );
  await pool(todo, CONCURRENCY, async (b) => {
    const rows = (await readRows(b, ["names", "country", "subtype", "class", "region", "bbox"], b.start, b.end)) as AreaRow[];
    rows.forEach((r, i) => {
      if (r.country !== country || r.class !== "land" || r.subtype === "country" || !r.names?.primary) return;
      out.push({
        name: r.names.primary,
        names: [...new Set([r.names.primary, ...Object.values(r.names.common ?? {})].map(fold))],
        type: r.subtype,
        region: r.region,
        box: [r.bbox.xmin, r.bbox.ymin, r.bbox.xmax, r.bbox.ymax],
        source: { url: b.url, size: b.size, row: b.start + i },
      });
    });
  });
  return out;
}

/** What someone who types a name most likely means: New York the city before the state, Iași the town before the county around it. */
const CITY_TYPES = ["locality", "localadmin", "county", "region", "macrohood", "neighborhood", "microhood"];
const boxSize = ([w, s, e, n]: Box) => (e - w) * (n - s);

/** Picks the area for "Austin, TX" and, inside it, "Hyde Park". Null when there is none by that name. */
export function pickArea(all: AreaEntry[], city: string, part?: string | null): AreaEntry | null {
  const [name = "", ...hints] = city.split(",").map(fold).filter(Boolean);
  const inRegion = (e: AreaEntry, hint: string) =>
    fold(e.region ?? "").split(" ").pop() === hint ||
    all.some((r) => r.type === "region" && r.region === e.region && r.names.includes(hint));
  const rank = (e: AreaEntry) => {
    const i = CITY_TYPES.indexOf(e.type);
    return i < 0 ? CITY_TYPES.length : i;
  };
  const named = all.filter((e) => e.names.includes(name));
  const hinted = named.filter((e) => hints.some((h) => inRegion(e, h)));
  const found = (hinted.length ? hinted : named).sort((a, b) => rank(a) - rank(b) || boxSize(b.box) - boxSize(a.box))[0];
  if (!found || !part) return found ?? null;

  const wanted = fold(part);
  const inside = all.filter((e) => {
    const lon = (e.box[0] + e.box[2]) / 2;
    const lat = (e.box[1] + e.box[3]) / 2;
    return e !== found && e.names.includes(wanted) && overlaps([lon, lat, lon, lat], found.box);
  });
  return inside.sort((a, b) => boxSize(b.box) - boxSize(a.box))[0] ?? null;
}

/** Point in polygon by counting the edges crossed on the way out; holes cancel themselves out. */
export function containsPoint(g: Geometry, lon: number, lat: number): boolean {
  const polygons = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) as Ring[][];
  return polygons.some((rings) => {
    let inside = false;
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[j];
        if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
      }
    return inside;
  });
}

/** Kept while the app runs: the areas of one country, for the release they came from. */
let areas: { release: string; entries: AreaEntry[] } | null = null;

export async function findArea(city: string, part: string | null, signal?: AbortSignal): Promise<Area> {
  const release = await latestRelease(signal);
  if (areas?.release !== release) areas = { release, entries: await readAreas(release, REGION.country, signal) };
  const entry = pickArea(areas.entries, city, part);
  if (!entry) {
    if (part && pickArea(areas.entries, city)) throw new Error(`the open data has no area called “${part}” in ${city}. Search the whole city instead.`);
    throw new Error(`the open data has no place called “${city}” in ${REGION.countryName}. Check the spelling, or try the nearest larger town.`);
  }
  const { url, size, row } = entry.source;
  return {
    name: entry.region ? `${entry.name} (${entry.region})` : entry.name,
    key: `${release} ${url} ${row}`,
    box: entry.box,
    async border(signal) {
      const [{ geometry }] = (await readRows(await openFile({ url, size }, signal), ["geometry"], row, row + 1)) as { geometry: Geometry }[];
      return geometry;
    },
  };
}

// ── places ───────────────────────────────────────────────────────────

type PlaceRow = {
  names: { primary: string | null } | null;
  phones: string[] | null;
  websites: string[] | null;
  socials: string[] | null;
  emails: string[] | null;
  confidence: number | null;
  brand: unknown;
  operating_status: string | null;
  taxonomy: { hierarchy: string[] | null } | null;
  addresses: { freeform: string | null; locality: string | null; postcode: string | null; region: string | null }[] | null;
  bbox: { xmin: number; ymin: number };
};

/** Null for places nobody would call about a website: no phone, closed, part of a chain, a monument… */
export function toOpenPlace(r: PlaceRow): OpenPlace | null {
  const name = r.names?.primary?.trim();
  const phone = r.phones?.find(Boolean);
  const categories = r.taxonomy?.hierarchy ?? [];
  if (!name || !phone || r.brand || /closed/.test(r.operating_status ?? "")) return null;
  if ((r.confidence ?? 0) < MIN_CONFIDENCE || NOT_BUSINESSES.has(categories[0])) return null;
  const a = r.addresses?.[0];
  return {
    name,
    phone,
    websites: r.websites ?? [],
    socials: r.socials ?? [],
    emails: r.emails ?? [],
    categories,
    street: a?.freeform?.trim() || null,
    city: a?.locality?.trim() || null,
    postcode: a?.postcode?.trim() || null,
    region: a?.region?.trim() || null,
    confidence: r.confidence ?? 0,
  };
}

/** The last area read, so a second search in the same city starts at once. One, because a big city is a lot of memory. */
let lastPlaces: { key: string; places: OpenPlace[] } | null = null;

export async function placesIn(
  area: Area,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<OpenPlace[]> {
  if (lastPlaces?.key === area.key) return lastPlaces.places;
  lastPlaces = null;
  const files = (await dataFiles(area.key.split(" ")[0], "places/place", opts.signal)).filter((f) => overlaps(f.box, area.box));
  const todo = (await Promise.all(files.map(async (f) => blocks(await openFile(f, opts.signal))))).flat().filter((b) => {
    const box = blockBox(b);
    return !box || overlaps(box, area.box);
  });
  if (todo.reduce((n, b) => n + b.end - b.start, 0) > MAX_ROWS) throw new Error(`${area.name} is too large to search at once. Pick a city in it.`);

  const inBox: { place: OpenPlace; lon: number; lat: number }[] = [];
  let done = 0;
  const columns = ["names", "phones", "websites", "socials", "emails", "confidence", "brand", "operating_status", "taxonomy", "addresses", "bbox"];
  const readAll = pool(todo, CONCURRENCY, async (b) => {
    opts.signal?.throwIfAborted();
    for (const r of (await readRows(b, columns, b.start, b.end)) as PlaceRow[]) {
      const { xmin: lon, ymin: lat } = r.bbox;
      const place = overlaps([lon, lat, lon, lat], area.box) ? toOpenPlace(r) : null;
      if (place) inBox.push({ place, lon, lat });
    }
    opts.onProgress?.(++done, todo.length);
  });
  const [border] = await Promise.all([area.border(opts.signal), readAll]);
  const places = inBox.filter((p) => containsPoint(border, p.lon, p.lat)).map((p) => p.place);
  lastPlaces = { key: area.key, places };
  return places;
}
