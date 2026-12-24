/**
 * Whether a stylesheet arrived. Servers can answer with a page instead of a
 * missing file, which browsers count as loaded, but without any rules.
 */
export function hasRules(link: HTMLLinkElement): boolean {
  try {
    return (link.sheet?.cssRules.length ?? 0) > 0;
  } catch {
    return false; // Never arrived
  }
}
