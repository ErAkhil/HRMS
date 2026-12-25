// Notes the system writes on absences it records by itself, so a holiday added later can clear exactly those.

/** The day-end job (or a rejected leave on a settled day) found no clock-in on a working day. */
export const NO_SHOW = 'No clock-in recorded';
export const HALF_DAY_NO_SHOW = 'Half day on leave; no attendance for the other half';
export const LEAVE_CANCELLED = 'Leave cancelled';
export const AUTO_ABSENCE_NOTES = [NO_SHOW, HALF_DAY_NO_SHOW, LEAVE_CANCELLED];

/** Written by a manual status change, which a holiday must not undo. */
export const SET_MANUALLY = 'Set manually';
