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
const allZero = (g: readonly number[], from: number, to: number) => g.slice(from, to).every((x) => x === 0)

/** The IPv4 address carried inside an IPv6 one: mapped, compatible, NAT64 (64:ff9b::/96) or 6to4 (2002::/16). */
function embeddedV4(g: readonly number[]): string | undefined {
  if (allZero(g, 0, 5) && (g[5] === 0xffff || g[5] === 0)) return dotted(g[6]!, g[7]!)
  if (g[0] === 0x64 && g[1] === 0xff9b && allZero(g, 2, 6)) return dotted(g[6]!, g[7]!)
  if (g[0] === 0x2002) return dotted(g[1]!, g[2]!)
  return undefined
}

/** IPv6 prefixes that are never public: unique local, link-local, site-local, multicast, documentation. */
const V6_PRIVATE: readonly [first: number, mask: number, second?: number][] = [
  [0xfc00, 0xfe00], // fc00::/7
  [0xfe80, 0xffc0], // fe80::/10
  [0xfec0, 0xffc0], // fec0::/10
  [0xff00, 0xff00], // ff00::/8
  [0x2001, 0xffff, 0x0db8], // 2001:db8::/32
]

function isPrivateV6(g: readonly number[]): boolean {
  const embedded = embeddedV4(g)
  if (embedded !== undefined && isPrivateV4(embedded)) return true
  return V6_PRIVATE.some(([first, mask, second]) => (g[0]! & mask) === first && (second === undefined || g[1] === second))
}

/**
 * True for loopback, private, link-local, carrier-grade NAT, multicast, documentation, reserved and unspecified
 * addresses (IPv4 and IPv6), including IPv4 inside IPv6 in every notation: ::ffff:127.0.0.1, ::ffff:7f00:1,
 * ::127.0.0.1, NAT64 and 6to4. Security review 2026-12-05, M-8 and N-13.
 */
export function isPrivateAddress(raw: string): boolean {
  const ip = raw.replace(/^\[|\]$/g, "").toLowerCase().split("%")[0]!
  if (isIP(ip) === 4) return isPrivateV4(ip)
  const g = groups(ip)
  return g ? isPrivateV6(g) : false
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
