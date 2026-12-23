import type { SeatState } from '../plan/seat-limits.logic';

/** The seat state to show after adding people, or null when there is nothing worth warning about. */
export function seatWarning(state: SeatState): SeatState | null {
  return state.limit !== null && (state.warn || state.overLimit) ? state : null;
}
