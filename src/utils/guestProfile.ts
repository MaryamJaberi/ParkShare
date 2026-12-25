// The neighbour's own details for the public booking form, kept in this browser only.
export type Residency = 'resident' | 'visitor';

export interface SavedGuest {
  name?: string;
  phone?: string;
  unit?: string;
  plate?: string;
  residency?: Residency;
}

const KEY = 'parkshare_guest_v1';

export function readGuest(): SavedGuest {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') ?? {};
  } catch {
    return {};
  }
}

export function saveGuest(patch: SavedGuest): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readGuest(), ...patch }));
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function forgetGuest(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Ignore storage errors in private browsing
  }
}

/** A signed-in resident has already said that they live here: fill only what this browser does not know yet. */
export function rememberResident(details: Omit<SavedGuest, 'residency'>): void {
  const known = readGuest();
  saveGuest({
    name: known.name || details.name,
    phone: known.phone || details.phone,
    unit: known.unit || details.unit,
    residency: 'resident',
  });
}
