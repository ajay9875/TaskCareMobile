// utils/authAlerts.ts
let accessDeniedShown = false;

export const authAlerts = {
  // true only the first time after a login; later calls return false
  claimAccessDenied(): boolean {
    if (accessDeniedShown) return false;
    accessDeniedShown = true;
    return true;
  },
  // call on explicit logout so a stray 401 doesn't also show "Access Denied"
  suppressAccessDenied() {
    accessDeniedShown = true;
  },
  // call after a successful login
  reset() {
    accessDeniedShown = false;
  },
};