/**
 * Adresssuche und Streckenberechnung über kostenlose OpenStreetMap-Dienste –
 * ohne API-Key. Läuft vollständig im Browser.
 *
 *  - Photon (komoot)  → Adress-/Namenssuche (Autocomplete, auch Firmen/POIs)
 *  - OSRM             → Fahrstrecke (Auto) zwischen zwei Koordinaten
 *
 * Hinweis: Die öffentlichen Demo-Server haben Fair-Use-Limits.
 * Für den persönlichen Gebrauch reicht das problemlos.
 */

const PHOTON = "https://photon.komoot.io/api";
const OSRM = "https://router.project-osrm.org";

// Ungefährer Mittelpunkt Deutschlands – bevorzugt deutsche Treffer.
const BIAS = { lat: 51.1, lon: 10.4 };

export interface GeoSuggestion {
  description: string;
  lat: number;
  lon: number;
}

interface PhotonProps {
  name?: string;
  street?: string;
  housenumber?: string;
  postcode?: string;
  city?: string;
  town?: string;
  village?: string;
  district?: string;
  state?: string;
  country?: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }; // [lon, lat]
  properties: PhotonProps;
}

/** Baut aus den Photon-Feldern eine gut lesbare Adresszeile. */
function buildLabel(p: PhotonProps): string {
  const street = [p.street, p.housenumber].filter(Boolean).join(" ").trim();
  const city = [p.postcode, p.city || p.town || p.village || p.district]
    .filter(Boolean)
    .join(" ")
    .trim();

  const parts: string[] = [];
  if (p.name) parts.push(p.name);
  if (street && street !== p.name) parts.push(street);
  if (city) parts.push(city);
  if (p.country && p.country !== "Deutschland" && p.country !== "Germany")
    parts.push(p.country);

  // Falls gar nichts zusammenkam, wenigstens den Namen/Ort zeigen
  if (parts.length === 0)
    return p.name || p.city || p.state || p.country || "Unbekannt";
  return parts.join(", ");
}

/** Adressvorschläge zu einem Suchbegriff (für das Autocomplete). */
export async function searchAddresses(
  query: string,
  signal?: AbortSignal
): Promise<GeoSuggestion[]> {
  const url = new URL(PHOTON);
  url.searchParams.set("q", query);
  url.searchParams.set("lang", "de");
  url.searchParams.set("limit", "8");
  url.searchParams.set("lat", String(BIAS.lat));
  url.searchParams.set("lon", String(BIAS.lon));

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) throw new Error(`Adresssuche fehlgeschlagen (${res.status}).`);
  const data = (await res.json()) as { features?: PhotonFeature[] };

  const seen = new Set<string>();
  const out: GeoSuggestion[] = [];
  for (const f of data.features ?? []) {
    const description = buildLabel(f.properties);
    if (seen.has(description)) continue;
    seen.add(description);
    out.push({
      description,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    });
  }
  return out;
}

/** Erste passende Koordinate zu einer Adresse (Geocoding). */
export async function geocode(address: string): Promise<GeoSuggestion> {
  const results = await searchAddresses(address);
  if (results.length === 0) {
    throw new Error(`Adresse nicht gefunden: „${address}“.`);
  }
  return results[0];
}

/** Fahrstrecke in km zwischen zwei Adressen (über Geocoding + OSRM). */
export async function routeDistanceKm(
  origin: string,
  destination: string
): Promise<{ distanceKm: number; durationMin: number }> {
  const [a, b] = await Promise.all([geocode(origin), geocode(destination)]);
  const url = `${OSRM}/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Streckenberechnung fehlgeschlagen (${res.status}).`);
  const data = (await res.json()) as {
    code: string;
    routes?: Array<{ distance: number; duration: number }>;
  };
  const route = data.routes?.[0];
  if (data.code !== "Ok" || !route) {
    throw new Error("Keine Route gefunden. Bitte Adressen prüfen.");
  }
  return {
    distanceKm: Math.round((route.distance / 1000) * 100) / 100,
    durationMin: Math.round(route.duration / 60),
  };
}
