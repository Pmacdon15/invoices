import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/*
 * Guards for fetching a URL someone else supplied (the MCP logo tool's
 * image_url): only https on the standard port, no credentials in the URL, and
 * a host that resolves to public internet addresses only, so the server can't
 * be pointed at itself, a private network or a cloud metadata endpoint.
 */

/**
 * Whether an IP address is one the server must not fetch from: loopback,
 * private, link-local, carrier-grade NAT, benchmarking, multicast, reserved,
 * or an IPv6 form that can embed an IPv4 address. Anything that isn't an IP
 * address counts as not public too.
 */
export function isNonPublicAddress(address: string): boolean {
  const ip = address.toLowerCase();
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (isIP(ip) === 6) {
    // "::" covers unspecified, loopback and IPv4-mapped/compatible forms;
    // fc/fd unique local, fe8-feb link-local, ff multicast, 64:ff9b NAT64,
    // 2002 6to4.
    return /^(::|f[cd]|fe[89ab]|ff|64:ff9b:|2002:)/.test(ip);
  }
  return true;
}

/** The addresses a host name resolves to (or the address itself). */
async function addressesOf(host: string): Promise<string[]> {
  if (isIP(host)) return [host];
  const found = await lookup(host, { all: true });
  return found.map((entry) => entry.address);
}

/**
 * Why the server shouldn't fetch this URL, as the end of a sentence
 * ("image_url must ..."), or null when it is a public https URL.
 */
export async function unsafeUrlReason(url: URL): Promise<string | null> {
  if (url.protocol !== "https:") return "must start with https://";
  if (url.username || url.password) {
    return "can't include a user name or password";
  }
  if (url.port) return "must use the standard https port";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  try {
    addresses = await addressesOf(host);
  } catch {
    return "points to a host that couldn't be found";
  }
  if (addresses.length === 0 || addresses.some(isNonPublicAddress)) {
    return "must point to a public internet address";
  }
  return null;
}
