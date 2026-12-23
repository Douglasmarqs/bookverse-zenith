/**
 * Which addresses a server-side fetch on a user's behalf must never reach:
 * loopback, private networks, link-local (cloud metadata), carrier NAT,
 * multicast, documentation and reserved ranges, in IPv4 and IPv6,
 * including IPv6 forms that carry an IPv4 address inside (mapped,
 * compatible, NAT64, 6to4, Teredo).
 */
import { isIP } from "node:net";

function v4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

function privateV4(n: number[]): boolean {
  const [a = 0, b = 0, c = 0] = n;
  return (
    a === 0 || // "this" network
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) || // IETF, TEST-NET-1
    (a === 192 && b === 88 && c === 99) || // 6to4 relay
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 198 && b === 51 && c === 100) || // TEST-NET-2
    (a === 203 && b === 0 && c === 113) || // TEST-NET-3
    a >= 224 // multicast, reserved, broadcast
  );
}

/** "::ffff:7f00:1" → [0,0,0,0,0,0xffff,0x7f00,1]; null when not IPv6. */
function v6Hextets(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  // A trailing dotted IPv4 counts as two hextets.
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const v4 = v4Parts(dotted[2]!);
    if (!v4) return null;
    s = `${dotted[1]}${((v4[0]! << 8) | v4[1]!).toString(16)}:${((v4[2]! << 8) | v4[3]!).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  const nums = all.map((h) => (/^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN));
  return nums.length === 8 && nums.every((n) => Number.isFinite(n)) ? nums : null;
}

function embeddedV4(hi: number, lo: number): number[] {
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
}

function privateV6(h: number[]): boolean {
  const [a, b, c, d, e, f, g, i] = h as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const zeroPrefix = a === 0 && b === 0 && c === 0 && d === 0 && e === 0;
  if (zeroPrefix && f === 0 && g === 0 && (i === 0 || i === 1)) return true; // :: and ::1
  if (zeroPrefix && (f === 0xffff || f === 0)) return privateV4(embeddedV4(g, i)); // mapped / compatible
  if (a === 0x64 && b === 0xff9b) return privateV4(embeddedV4(g, i)); // NAT64
  if (a === 0x2002) return privateV4(embeddedV4(b, c)); // 6to4
  if (a === 0x2001 && b === 0) return true; // Teredo: tunnels to anywhere
  if (a === 0x2001 && b === 0xdb8) return true; // documentation
  if ((a & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
  if ((a & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((a & 0xffc0) === 0xfec0) return true; // old site-local
  if ((a & 0xff00) === 0xff00) return true; // multicast
  if (a === 0x100 && b === 0 && c === 0 && d === 0) return true; // discard 100::/64
  return false;
}

/** True when `ip` must not be fetched. Anything unparseable counts as private. */
export function isPrivateAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "");
  const kind = isIP(bare.split("%")[0]!);
  if (kind === 4) {
    const n = v4Parts(bare);
    return !n || privateV4(n);
  }
  if (kind === 6) {
    const h = v6Hextets(bare);
    return !h || privateV6(h);
  }
  return true;
}
