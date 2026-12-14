export const PRIVATE_API_URL_WARNING =
  'The API base URL is not set correctly for this server. Set PUBLIC_API_BASE_URL.';

export interface PublicApiBaseInput {
  nodeEnv?: string;
  publicBaseUrl?: string;
  allowedHosts?: string;
  trustProxy?: boolean;
  protocol?: string;
  host?: string;
  forwardedProto?: string;
  forwardedHost?: string;
}

export interface PublicApiBaseUrl {
  baseUrl: string;
  source: 'env' | 'request' | 'rejected';
  privateHost: boolean;
  warning: string | null;
}

interface HostParts {
  hostname: string;
  port?: string;
}

function firstHeaderValue(value?: string) {
  return (value || '').split(',')[0]?.trim() || '';
}

function isAsciiDigit(value: string | undefined): value is string {
  return value !== undefined && value >= '0' && value <= '9';
}

function isAsciiDigits(value: string) {
  if (!value) return false;
  for (const character of value) {
    if (!isAsciiDigit(character)) return false;
  }
  return true;
}

function ipv4Parts(host: string): number[] | null {
  const octets = host.split('.');
  if (octets.length !== 4 || octets.some((octet) => octet.length > 3 || !isAsciiDigits(octet))) return null;
  return octets.map(Number);
}

function stripTrailingSlashes(value: string) {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}

function splitHost(value: string): HostParts | null {
  const raw = value.trim();
  if (!raw || raw.includes('/') || raw.includes(' ') || raw.includes('@')) return null;
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end <= 1) return null;
    const hostname = raw.slice(1, end);
    const rest = raw.slice(end + 1);
    if (rest && !rest.startsWith(':')) return null;
    const port = rest.slice(1);
    if (port && (!isAsciiDigits(port) || Number(port) < 1 || Number(port) > 65535)) return null;
    return { hostname, port: port || undefined };
  }
  const colon = raw.lastIndexOf(':');
  if (colon > -1 && raw.indexOf(':') === colon) {
    const hostname = raw.slice(0, colon);
    const port = raw.slice(colon + 1);
    if (!hostname || !isAsciiDigits(port) || Number(port) < 1 || Number(port) > 65535) return null;
    return { hostname, port };
  }
  for (const character of raw) {
    const isAsciiLetter = (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z');
    if (!isAsciiLetter && !isAsciiDigit(character) && character !== '.' && character !== '-') return null;
  }
  return { hostname: raw };
}

function protocolOf(value?: string) {
  const header = firstHeaderValue(value).toLowerCase();
  const protocol = header.endsWith(':') ? header.slice(0, -1) : header;
  return protocol === 'https' ? 'https' : 'http';
}

function originFrom(protocol: string, parts: HostParts) {
  const proto = protocol === 'https' ? 'https' : 'http';
  const defaultPort = proto === 'https' ? '443' : '80';
  const port = parts.port && parts.port !== defaultPort ? `:${parts.port}` : '';
  const hostname = parts.hostname.includes(':') ? `[${parts.hostname}]` : parts.hostname;
  return `${proto}://${hostname}${port}`;
}

export function isPrivateApiHost(hostname: string) {
  let host = hostname.toLowerCase();
  if (host.startsWith('[')) host = host.slice(1);
  if (host.endsWith(']')) host = host.slice(0, -1);
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return true;
  if (host.endsWith('.local')) return true;
  const mappedIpv4Prefix = '::ffff:';
  const mappedIpv4 = host.startsWith(mappedIpv4Prefix) ? ipv4Parts(host.slice(mappedIpv4Prefix.length)) : null;
  if (mappedIpv4) return isPrivateApiHost(host.slice(mappedIpv4Prefix.length));
  const ipv4 = ipv4Parts(host);
  if (ipv4) {
    const [a, b, c, d] = ipv4;
    if ([a, b, c, d].some((part) => part > 255)) return true;
    return a === 10
      || a === 127
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || a === 0;
  }
  if (host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
  return false;
}

function envOrigin(value?: string): { baseUrl: string; parts: HostParts } | null {
  const trimmed = (value || '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (
      url.username
      || url.password
      || url.search
      || url.hash
      || (url.protocol !== 'http:' && url.protocol !== 'https:')
    ) return null;
    const parts = splitHost(url.host);
    if (!parts) return null;
    const path = stripTrailingSlashes(url.pathname);
    return { baseUrl: `${originFrom(url.protocol.replace(':', ''), parts)}${path}`, parts };
  } catch {
    return null;
  }
}

function allowlistEntries(input: PublicApiBaseInput) {
  const entries = (input.allowedHosts || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const fromEnv = envOrigin(input.publicBaseUrl);
  if (fromEnv) entries.push(fromEnv.parts.port ? `${fromEnv.parts.hostname.toLowerCase()}:${fromEnv.parts.port}` : fromEnv.parts.hostname.toLowerCase());
  return entries;
}

function hostAllowed(parts: HostParts, input: PublicApiBaseInput, protocol: string) {
  const hostname = parts.hostname.toLowerCase();
  const development = input.nodeEnv !== 'production';
  if (development && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname.endsWith('.local') || isPrivateApiHost(hostname))) {
    return true;
  }
  return allowlistEntries(input).some((entry) => {
    const allowed = splitHost(entry);
    if (!allowed) return false;
    if (allowed.hostname.toLowerCase() !== hostname) return false;
    if (allowed.port) return allowed.port === parts.port;
    if (!parts.port) return true;
    return parts.port === (protocol === 'https' ? '443' : '80');
  });
}

function rejected(warning: string): PublicApiBaseUrl {
  return { baseUrl: '', source: 'rejected', privateHost: false, warning };
}

export function getPublicApiBaseUrl(input: PublicApiBaseInput): PublicApiBaseUrl {
  const configured = envOrigin(input.publicBaseUrl);
  if ((input.publicBaseUrl || '').trim()) {
    if (!configured) return rejected('PUBLIC_API_BASE_URL is not a valid http(s) origin.');
    const privateHost = isPrivateApiHost(configured.parts.hostname);
    return {
      baseUrl: configured.baseUrl,
      source: 'env',
      privateHost,
      warning: privateHost ? PRIVATE_API_URL_WARNING : null,
    };
  }

  const trustForwarded = Boolean(input.trustProxy);
  const hostHeader = trustForwarded
    ? firstHeaderValue(input.forwardedHost) || input.host || ''
    : input.host || '';
  const protocol = trustForwarded
    ? protocolOf(firstHeaderValue(input.forwardedProto) || input.protocol)
    : protocolOf(input.protocol);
  const parts = splitHost(hostHeader);
  if (!parts || !parts.hostname) {
    return rejected('Set PUBLIC_API_BASE_URL before sharing links.');
  }
  if (!hostAllowed(parts, input, protocol)) {
    return rejected('The detected host is not on the allowlist. Set PUBLIC_API_BASE_URL before sharing links.');
  }
  const privateHost = isPrivateApiHost(parts.hostname);
  return {
    baseUrl: originFrom(protocol, parts),
    source: 'request',
    privateHost,
    warning: privateHost ? PRIVATE_API_URL_WARNING : null,
  };
}
