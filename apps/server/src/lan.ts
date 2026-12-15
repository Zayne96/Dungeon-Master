/**
 * This computer's addresses that phones on the home network can reach,
 * best first: home Wi-Fi ranges before others, and VPN or virtual adapters
 * (Radmin, Hamachi, WSL, VirtualBox, Docker...) left out, since a phone on
 * the Wi-Fi cannot reach them.
 */
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

const VIRTUAL =
  /vpn|radmin|hamachi|zerotier|tailscale|wireguard|virtual|vbox|vmware|vethernet|hyper-?v|wsl|docker|br-|veth|tap|tun|utun|loopback/i;

function rank(ip: string): number {
  if (ip.startsWith("192.168.")) return 0;
  if (ip.startsWith("10.")) return 1;
  const m = /^172\.(\d+)\./.exec(ip);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return 2;
  if (ip.startsWith("169.254.")) return 9; // no network yet
  return 5; // public or VPN-style ranges (e.g. 26.x, 25.x, 100.64.x)
}

function interfaces() {
  // Restricted runtimes may deny network adapter enumeration. Keep local play available.
  try {
    return networkInterfaces();
  } catch {
    return {};
  }
}

export function lanAddresses(ifaces: NodeJS.Dict<NetworkInterfaceInfo[]> = interfaces()): string[] {
  const all = Object.entries(ifaces).flatMap(([name, list]) =>
    (list ?? [])
      .filter((a) => a.family === "IPv4" && !a.internal)
      .map((a) => ({ ip: a.address, virtual: VIRTUAL.test(name), r: rank(a.address) })),
  );
  const real = all.filter((a) => !a.virtual && a.r < 5);
  const pick = real.length ? real : all.filter((a) => a.r < 9);
  return [...pick]
    .sort((a, b) => a.r - b.r)
    .map((a) => a.ip)
    .filter((ip, i, xs) => xs.indexOf(ip) === i);
}
