import tls from "node:tls";

/**
 * Trust the operating system's certificate store as well as the one bundled with Node.
 *
 * Outbound HTTPS (street search, the Allora network, an AI provider) otherwise fails on machines
 * whose traffic passes through a company or antivirus proxy, because that proxy's root certificate
 * lives only in the system store. Adding trusted roots never weakens verification.
 */
export function trustSystemCertificates(): number {
  if (typeof tls.setDefaultCACertificates !== "function" || typeof tls.getCACertificates !== "function") return 0;
  try {
    const system = tls.getCACertificates("system");
    if (system.length === 0) return 0;
    tls.setDefaultCACertificates([...new Set([...tls.getCACertificates("default"), ...system])]);
    return system.length;
  } catch {
    return 0;
  }
}
