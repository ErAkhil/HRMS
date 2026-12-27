/** The stored form of a channel name: trimmed, lowercase, spaces as dashes. */
export function channelSlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

/**
 * Only public channels claim a name in the company; a private one claims nothing,
 * so creating any channel can never reveal that a hidden private channel exists.
 */
export function publicNameFor(slug: string, isPrivate: boolean): string | null {
  return isPrivate ? null : slug;
}
