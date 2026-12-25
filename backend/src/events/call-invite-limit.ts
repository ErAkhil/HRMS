/** How many calls one socket may start in a minute; more is someone ringing a colleague over and over. */
export const INVITES_PER_MINUTE = 5;
const WINDOW_MS = 60_000;

/** Records a call invite from one socket and says whether it is over the limit (then it is not sent). */
export function tooManyInvites(session: { invites?: number[] }, now = Date.now()): boolean {
  const recent = (session.invites ?? []).filter((at) => at > now - WINDOW_MS);
  if (recent.length >= INVITES_PER_MINUTE) {
    session.invites = recent;
    return true;
  }
  session.invites = [...recent, now];
  return false;
}
