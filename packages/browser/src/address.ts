// Private, loopback and link-local addresses (the browser tool must not reach them behind the user's back).
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

const V4_PRIVATE: readonly [number, number][] = [
  [0x00000000, 8], // 0.0.0.0/8 "this" network
  [0x0a000000, 8], // 10.0.0.0/8
  [0x64400000, 10], // 100.64.0.0/10 (carrier-grade NAT)
  [0x7f000000, 8], // 127.0.0.0/8
  [0xa9fe0000, 16], // 169.254.0.0/16 (link-local, cloud metadata)
  [0xac100000, 12], // 172.16.0.0/12
  [0xc0000000, 24], // 192.0.0.0/24 (IETF protocol assignments)
  [0xc0000200, 24], // 192.0.2.0/24 (documentation)
  [0xc0a80000, 16], // 192.168.0.0/16
  [0xc6120000, 15], // 198.18.0.0/15 (benchmarking)
  [0xc6336400, 24], // 198.51.100.0/24 (documentation)
  [0xcb007100, 24], // 203.0.113.0/24 (documentation)
  [0xe0000000, 4], // 224.0.0.0/4 multicast
  [0xf0000000, 4], // 240.0.0.0/4 reserved and broadcast
]

function v4(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0
}

function isPrivateV4(ip: string): boolean {
  return V4_PRIVATE.some(([net, bits]) => (v4(ip) & (bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0)) >>> 0 === net)
}

/** The eight 16-bit groups of an IPv6 address, or undefined when it is not one. Accepts a dotted IPv4 tail. */
function groups(ip: string): number[] | undefined {
  if (isIP(ip) !== 6) return undefined
  let text = ip
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)
  if (tail) {
    const n = v4(tail[1]!)
    text = text.slice(0, -tail[1]!.length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [head = "", rest] = text.split("::")
  const left = head ? head.split(":") : []
  const right = rest === undefined ? [] : rest ? rest.split(":") : []
  const missing = 8 - left.length - right.length
  const all = rest === undefined ? left : [...left, ...Array<string>(Math.max(0, missing)).fill("0"), ...right]
  const out = all.map((g) => parseInt(g, 16))
  return out.length === 8 && out.every((g) => g >= 0 && g <= 0xffff) ? out : undefined
}

const dotted = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`

/**
 * True for loopback, private, link-local, carrier-grade NAT, multicast, documentation, reserved and unspecified
 * addresses (IPv4 and IPv6), including IPv4 inside IPv6 in every notation: ::ffff:127.0.0.1, ::ffff:7f00:1,
 * ::127.0.0.1, NAT64 (64:ff9b::/96) and 6to4 (2002::/16). Security review 2026-12-05, M-8 and N-13.
 */
export function isPrivateAddress(raw: string): boolean {
  const ip = raw.replace(/^\[|\]$/g, "").toLowerCase().split("%")[0]!
  if (isIP(ip) === 4) return isPrivateV4(ip)
  const g = groups(ip)
  if (!g) return false
  const [a, b, c, d, e, f, x, y] = g as [number, number, number, number, number, number, number, number]
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && (f === 0xffff || f === 0)) return isPrivateV4(dotted(x, y)) // mapped, compatible, ::, ::1
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0 && x === 0 && y <= 1) return true
  if (a === 0x64 && b === 0xff9b && c === 0 && d === 0 && e === 0 && f === 0) return isPrivateV4(dotted(x, y)) // NAT64
  if (a === 0x2002) return isPrivateV4(dotted(b, c)) // 6to4
  if ((a & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
  if ((a & 0xffc0) === 0xfe80 || (a & 0xffc0) === 0xfec0) return true // link-local, site-local
  if ((a & 0xff00) === 0xff00) return true // multicast
  if (a === 0x2001 && b === 0x0db8) return true // documentation
  return false
}

/** True when a host name is or resolves to a private address (see isPrivateAddress). Unresolvable names count as public. */
export async function resolvesPrivate(host: string): Promise<boolean> {
  const name = host.replace(/^\[|\]$/g, "").toLowerCase()
  if (name === "localhost" || name.endsWith(".localhost")) return true
  if (isIP(name)) return isPrivateAddress(name)
  try {
    return (await lookup(name, { all: true })).some((a) => isPrivateAddress(a.address))
  } catch {
    return false
  }
}

/**
 * Whether a page may load a URL on `target`. After the user approved a public page, nothing private is loaded (no
 * redirect to 169.254.169.254, no script request to the intranet). After approving a private host (a local dev
 * server), only that host is reachable among the private ones.
 */
export function mayLoad(approvedHost: string, approvedPrivate: boolean, targetHost: string, targetPrivate: boolean): boolean {
  if (!targetPrivate) return true
  return approvedPrivate && targetHost.toLowerCase() === approvedHost.toLowerCase()
}
