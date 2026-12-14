export interface ParsedProjectLocationLink {
  latitude?: number;
  longitude?: number;
  locationName?: string;
}

export interface ProjectLocationDetails {
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export function projectLocationLabel(project: ProjectLocationDetails): string {
  const address = project.address?.trim();
  if (address) return address;
  const cityAndState = [project.city, project.state].filter(Boolean).join(", ");
  if (cityAndState) return cityAndState;
  if (project.latitude != null && project.longitude != null) {
    return `${project.latitude}, ${project.longitude}`;
  }
  return "Location not set";
}

function decodeLocationName(value: string): string | undefined {
  let name: string;
  try {
    name = decodeURIComponent(value.replace(/\+/g, " "))
      .replace(/,\s*$/, "")
      .trim();
  } catch {
    return undefined;
  }
  if (!name || isNumericCoordinatePair(name)) return undefined;
  return name;
}

function parseDecimalAt(value: string, start: number): { value: number; end: number } | undefined {
  let end = start;
  if (value[end] === "-") end += 1;
  const integerStart = end;
  while (value[end] >= "0" && value[end] <= "9") end += 1;
  if (end === integerStart) return undefined;
  if (value[end] === ".") {
    let decimalEnd = end + 1;
    while (value[decimalEnd] >= "0" && value[decimalEnd] <= "9") decimalEnd += 1;
    if (decimalEnd > end + 1) end = decimalEnd;
  }
  return { value: Number(value.slice(start, end)), end };
}

function skipWhitespace(value: string, start: number): number {
  let index = start;
  while (index < value.length && value[index].trim() === "") index += 1;
  return index;
}

function parseCoordinatePairAt(
  value: string,
  start: number,
  allowWhitespaceAroundComma = true,
): { coordinates: [number, number]; end: number } | undefined {
  const latitude = parseDecimalAt(value, start);
  if (!latitude) return undefined;
  const commaIndex = allowWhitespaceAroundComma ? skipWhitespace(value, latitude.end) : latitude.end;
  if (value[commaIndex] !== ",") return undefined;
  const longitudeStart = allowWhitespaceAroundComma ? skipWhitespace(value, commaIndex + 1) : commaIndex + 1;
  const longitude = parseDecimalAt(value, longitudeStart);
  if (!longitude) return undefined;
  return { coordinates: [latitude.value, longitude.value], end: longitude.end };
}

function validCoordinates([latitude, longitude]: [number, number]): [number, number] | undefined {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return undefined;
  return [latitude, longitude];
}

function isNumericCoordinatePair(value: string): boolean {
  const pair = parseCoordinatePairAt(value, 0);
  return pair !== undefined && skipWhitespace(value, pair.end) === value.length;
}

function coordinatesFrom(value: string | null): [number, number] | undefined {
  if (!value) return undefined;
  for (let start = 0; start < value.length; start += 1) {
    const pair = parseCoordinatePairAt(value, start);
    if (pair) return validCoordinates(pair.coordinates);
  }
  return undefined;
}

function coordinatesAfterMarker(
  value: string,
  marker: string,
  allowWhitespaceAroundComma: boolean,
): [number, number] | undefined {
  let markerIndex = value.indexOf(marker);
  while (markerIndex !== -1) {
    const pair = parseCoordinatePairAt(value, markerIndex + marker.length, allowWhitespaceAroundComma);
    if (pair) return validCoordinates(pair.coordinates);
    markerIndex = value.indexOf(marker, markerIndex + marker.length);
  }
  return undefined;
}

function embeddedCoordinatesFrom(value: string): [number, number] | undefined {
  let markerIndex = value.indexOf("!3d");
  while (markerIndex !== -1) {
    const latitude = parseDecimalAt(value, markerIndex + 3);
    if (latitude && value.startsWith("!4d", latitude.end)) {
      const longitude = parseDecimalAt(value, latitude.end + 3);
      if (longitude) return validCoordinates([latitude.value, longitude.value]);
    }
    markerIndex = value.indexOf("!3d", markerIndex + 3);
  }
  return undefined;
}

export function parseProjectLocationLink(value: string): ParsedProjectLocationLink | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" ||
      !(host === "google.com" || host.endsWith(".google.com") ||
        host === "maps.app.goo.gl" || host === "goo.gl")) return null;

  const placeMatch = url.pathname.match(/\/maps\/place\/([^/]+)/i);
  const locationName = placeMatch
    ? decodeLocationName(placeMatch[1])
    : decodeLocationName(
      url.searchParams.get("query") ||
      url.searchParams.get("q") ||
      url.searchParams.get("destination") ||
      "",
    );
  const coordinates =
    coordinatesAfterMarker(url.pathname, "@", false) ||
    coordinatesFrom(url.searchParams.get("query")) ||
    coordinatesFrom(url.searchParams.get("q")) ||
    coordinatesFrom(url.searchParams.get("ll")) ||
    coordinatesFrom(url.searchParams.get("destination")) ||
    embeddedCoordinatesFrom(url.href);

  if (!locationName && !coordinates) return null;
  return {
    ...(coordinates ? { latitude: coordinates[0], longitude: coordinates[1] } : {}),
    ...(locationName ? { locationName } : {}),
  };
}
