/**
 * Checks for the open data search: areas, categories, addresses, the website finder, and the score and script of leads
 * without reviews. Uses made-up data and a fake network. Run: npm run check:open-data
 */
import "./pin-region"; // first
import { isMapsSearch, mapsSearchUrl } from "../lib/maps-url";
import { containsPoint, fold, pickArea, toOpenPlace, type AreaEntry, type OpenPlace } from "../lib/overture-data";
import { buildScript, qualificationHeadline, scriptToText } from "../lib/pitch";
import { formatAddress, matchPlaces } from "../lib/providers/overture";
import { parseLocation } from "../lib/ingest";
import { reviewsUnknown, scoreReasons } from "../lib/scoring";
import { findWebsite, guessDomains, isAbout } from "../lib/website-finder";

let failures = 0;
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
}

function areas() {
  console.log("\n— areas —");
  const area = (name: string, type: string, region: string | null, box: AreaEntry["box"], ...other: string[]): AreaEntry => ({
    name, type, region, box, names: [name, ...other].map(fold), source: { url: "x", size: 1, row: 0 },
  });
  const all = [
    area("București", "region", "RO-B", [25.97, 44.33, 26.23, 44.54], "Bucharest"),
    area("Sector 1", "locality", "RO-B", [25.98, 44.43, 26.11, 44.54]),
    area("Sector 1", "locality", "RO-XX", [20, 46, 20.1, 46.1]),
    area("Pipera", "neighborhood", "RO-IF", [26.1, 44.48, 26.17, 44.54]),
    area("New York", "region", "US-NY", [-79.8, 40.5, -71.8, 45]),
    area("New York", "locality", "US-NY", [-74.3, 40.5, -73.7, 40.9]),
    area("Austin", "locality", "US-AR", [-92.02, 34.98, -91.97, 35.03]),
    area("Austin", "locality", "US-TX", [-97.94, 30.1, -97.56, 30.52]),
    area("Arkansas", "region", "US-AR", [-94.6, 33, -89.6, 36.5]),
  ];
  const pick = (city: string, part?: string) => {
    const a = pickArea(all, city, part);
    return a && `${a.name} ${a.type} ${a.region}`;
  };
  eq("accents don't matter", pick("bucuresti"), "București region RO-B");
  eq("names in other languages", pick("Bucharest"), "București region RO-B");
  eq("part of a city: the one inside it", pick("București", "Sector 1"), "Sector 1 locality RO-B");
  eq("a suburb just inside the box", pick("București", "Pipera"), "Pipera neighborhood RO-IF");
  eq("unknown part: null, not the whole city", pick("București", "Nowhere"), null);
  eq("a city before the state of the same name", pick("New York"), "New York locality US-NY");
  eq("no hint: the largest", pick("Austin"), "Austin locality US-TX");
  eq("state code", pick("Austin, AR"), "Austin locality US-AR");
  eq("state name", pick("Austin, Arkansas"), "Austin locality US-AR");
  eq("a hint that fits nothing is ignored", pick("Austin, USA"), "Austin locality US-TX");
  eq("unknown city", pick("Atlantis"), null);

  const square = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
  const holed = { type: "Polygon", coordinates: [square(0, 10), square(4, 6)] };
  eq("inside / in the hole / outside", [containsPoint(holed, 1, 1), containsPoint(holed, 5, 5), containsPoint(holed, 11, 5)], [true, false, false]);
  const two = { type: "MultiPolygon", coordinates: [[square(0, 1)], [square(5, 6)]] };
  eq("several parts", [containsPoint(two, 0.5, 0.5), containsPoint(two, 5.5, 5.5), containsPoint(two, 3, 3)], [true, true, false]);
}

const place = (over: Partial<OpenPlace>): OpenPlace => ({
  name: "Test", phone: "+40721000111", websites: [], socials: [], emails: [], categories: [], street: null, city: null, postcode: null, region: null, confidence: 0.9, ...over,
});

function places() {
  console.log("\n— places —");
  const row = {
    names: { primary: "Dent Art" }, phones: ["+40721000111"], websites: null, socials: null, emails: null, confidence: 0.8, brand: null,
    operating_status: null, taxonomy: { hierarchy: ["health_care", "dental_clinic"] }, addresses: null, bbox: { xmin: 0, ymin: 0 },
  };
  const kept = (over: object) => toOpenPlace({ ...row, ...over }) !== null;
  eq("a normal business is kept", kept({}), true);
  eq("left out: no phone, closed, chain, unlikely, monument", [
    kept({ phones: null }), kept({ operating_status: "permanently_closed" }), kept({ brand: { names: {} } }), kept({ confidence: 0.3 }), kept({ taxonomy: { hierarchy: ["cultural_and_historic", "monument"] } }),
  ], [false, false, false, false, false]);
  eq("no category is fine", kept({ taxonomy: null }), true);

  const all = [
    place({ name: "Smile", categories: ["health_care", "outpatient_care_facility", "dental_clinic"] }),
    place({ name: "Garage X", categories: ["travel_and_transportation", "automotive_service", "automotive_repair"] }),
    place({ name: "Instalatorul Vesel", categories: ["shopping", "hardware_store"] }),
    place({ name: "Teava SRL", categories: ["services_and_business", "home_service", "plumbing"] }),
    place({ name: "Barber Bros", categories: ["lifestyle_services", "personal_or_beauty_service", "barber"] }),
    place({ name: "Smokehouse", categories: ["food_and_drink", "restaurant", "barbecue_restaurant"] }),
    place({ name: "Top Roof", categories: ["services_and_business", "home_service", "roofing"] }),
  ];
  const found = (q: string) => matchPlaces(all, q).map((m) => m.place.name);
  eq("clinică dentară", found("clinică dentară"), ["Smile"]);
  eq("service auto / auto repair", [found("service auto"), found("auto repair")], [["Garage X"], ["Garage X"]]);
  eq("instalator: the category, and the word in a name", matchPlaces(all, "instalator").map((m) => [m.place.name, m.byCategory]), [["Instalatorul Vesel", false], ["Teava SRL", true]]);
  eq("barber isn't barbecue", found("barber"), ["Barber Bros"]);
  eq("roofers finds roofing", found("roofers"), ["Top Roof"]);
  eq("no match", [found("zeppelin"), found(" - ")], [[], []]);

  const back = (p: Partial<OpenPlace>, city: string) => parseLocation(formatAddress(place(p), city), city);
  eq("address", formatAddress(place({ street: "Calea Moșilor 90", city: "București", postcode: "030167" }), "București"), "Calea Moșilor 90, 030167 București");
  eq("sector from the postcode", back({ street: "Calea Moșilor 90", city: "BUCURESTI", postcode: "030167" }, "București"), { city: "Bucharest", neighborhood: "Sector 3" });
  eq("sector as the city", back({ street: "Str. X 1", city: "Sectorul 6", postcode: "060937" }, "București"), { city: "Bucharest", neighborhood: "Sector 6" });
  eq("a street isn't a city", back({ street: "Strada Lungă" }, "Brașov").city, "Brașov");
  eq("a town in capitals", back({ city: "CLUJ-NAPOCA" }, "Cluj").city, "Cluj-Napoca");
}

async function finder() {
  console.log("\n— website finder —");
  eq("address in the name first", guessDomains("Instalatorii.ro", "Bucharest", "RO")[0], "instalatorii.ro");
  eq("company form dropped", guessDomains("Crystal System S.R.L", "Bucharest", "RO").slice(0, 1), ["crystalsystem.ro"]);
  const has = (name: string, domain: string, country = "RO") => guessDomains(name, "Bucharest", country).includes(domain);
  eq("likely forms", [has("Teava SRL", "teava.ro"), has("Castronul Gustos", "castronul-gustos.ro"), has("Dent Art - cabinet", "dentart.ro"), has("Xpert Beauty București", "xpertbeauty.ro"), has("Agp Funerare Non Stop", "agpfunerare.ro")], [true, true, true, true, true]);
  eq("the country's own ending", [has("Joe's Plumbing", "joesplumbing.co.uk", "GB"), has("Joe's Plumbing", "joesplumbing.com", "US")], [true, true]);

  const b = { name: "Dent Art", phone: "+40721000111", city: "Bucharest" };
  eq("phone on the page, however it's written", ["0721 000 111", "0721.000.111", "+40 (721) 000-111"].map((p) => isAbout(`<p>Sunați ${p}</p>`, b)), [true, true, true]);
  eq("name and city", isAbout("<h1>Dent Art</h1> <p>București</p>", b), true);
  eq("name in another city, name only in a script", [isAbout("<h1>Dent Art</h1> Cluj", b), isAbout("<script>Dent Art București</script>", b)], [false, false]);
  eq("domain for sale", isAbout("Dent Art Bucharest: this domain is for sale. Buy this domain", b), false);
  eq("exact title counts on a local address only", [isAbout("<title>Dent Art</title>", b, true), isAbout("<title>Dent Art</title>", b)], [true, false]);

  const find = (pages: Record<string, string>, over: object = {}) => {
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (!(url in pages)) throw new TypeError("fetch failed");
      const res = new Response(pages[url]);
      Object.defineProperty(res, "url", { value: url });
      return res;
    }) as typeof fetch;
    return findWebsite({ ...b, ...over }, { fetchImpl, timeoutMs: 500, existsImpl: async () => true });
  };
  eq("own email domain is enough", await find({ "https://dentart-clinic.ro/": "" }, { emails: ["office@dentart-clinic.ro"] }), { websiteUrl: "https://dentart-clinic.ro/", websiteStatus: "ACTIVE" });
  eq("gmail says nothing", await find({ "https://gmail.com/": "" }, { emails: ["dentart@gmail.com"] }), null);
  eq("guessed address with the phone on it", await find({ "https://dentart.ro/": "Tel. 0721 000 111" }), { websiteUrl: "https://dentart.ro/", websiteStatus: "ACTIVE" });
  eq("guessed address without https", await find({ "http://dentart.ro/": "Tel. 0721 000 111" }), { websiteUrl: "http://dentart.ro/", websiteStatus: "HTTP_NO_SSL" });
  eq("somebody else's site at that address", await find({ "https://dentart.ro/": "Dent Art Cluj, 0264 000 000" }), null);
  eq("nothing there", await find({}), null);
}

function leads() {
  console.log("\n— score and script without reviews —");
  const lead = {
    businessName: "Dent Art", category: "Dental Clinic", city: "Bucharest", neighborhood: "Sector 3", websiteUrl: "https://www.facebook.com/dentart", websiteStatus: "SOCIAL_ONLY" as const,
    rating: null, reviewCount: 0, phone: "+40721000111", googleMapsUrl: mapsSearchUrl("Dent Art", "Str. X 1, București"),
  };
  const google = { ...lead, googleMapsUrl: "https://www.google.com/maps/place/?q=place_id:ChIJx" };
  eq("a search link isn't a listing", [isMapsSearch(lead.googleMapsUrl), isMapsSearch(google.googleMapsUrl)], [true, false]);
  eq("unknown isn't none", [reviewsUnknown(lead), reviewsUnknown(google), reviewsUnknown({ ...lead, rating: 4.5, reviewCount: 9 })], [true, false, false]);
  eq("the reasons say so", scoreReasons(lead).some((r) => r.label.startsWith("Reviews not known")), true);
  eq("headline", qualificationHeadline({ ...lead, websiteStatus: "NONE", websiteUrl: null }), "Found in open data, no website found");
  for (const websiteStatus of ["NONE", "SOCIAL_ONLY", "BROKEN", "HTTP_NO_SSL", "ACTIVE"] as const) {
    const text = scriptToText(buildScript({ ...lead, websiteStatus }));
    eq(`${websiteStatus}: no Google or review claims, nothing left to fill in`, /google|review|\{|listing/i.test(text), false);
  }
  eq("Google leads keep their script", scriptToText(buildScript(google)).includes("your Google listing"), true);
  eq("a cadence step's own script still wins", scriptToText(buildScript(lead, "Hi {businessName}")), "Hi Dent Art");
}

async function main() {
  areas();
  places();
  await finder();
  leads();
  console.log(failures === 0 ? "\nALL OPEN DATA CHECKS PASSED" : `\n${failures} FAILED`);
  if (failures) process.exitCode = 1;
}
main();
