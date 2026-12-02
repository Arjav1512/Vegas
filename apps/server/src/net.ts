import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

/** IPv4 addresses a phone on the same network can reach: not internal, not link-local (169.254.x.x). */
export function lanAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): string[] {
  const out: string[] = [];
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254.")) out.push(entry.address);
    }
  }
  return out;
}
