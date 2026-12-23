import { isConfigured, fetchPandits as fetchPanditsFromSupabase } from './supabaseClient';
import { getServiceMode, requestJson } from './apiClient';
import { get } from '../api';

// "Find Pandit Ji" page: one page of approved Pandit Ji plus the total.
// With a location (lat/lng, or a 6-digit PIN code) results are nearest
// first, each with a `travel` quote, and the response has `location`.
// sort: 'recommended' | 'distance' | 'price_asc' | 'price_desc'.
export function browsePandits({ page = 1, pageSize = 12, name, pincode, lat, lng, sort } = {}, { signal } = {}) {
  return get('/pandits/browse', {
    params: {
      page,
      page_size: pageSize,
      name: name || undefined,
      pincode: pincode || undefined,
      lat: lat ?? undefined,
      lng: lng ?? undefined,
      sort: sort || undefined,
    },
    signal,
  });
}

// Where distance is measured from for the logged-in visitor: their
// default address (pin or PIN centre, rounded) or a Pandit Ji's own
// profile -- { source, address_id, label, city, pincode, latitude, longitude }.
export function getMyDefaultLocation({ signal } = {}) {
  return get('/me/addresses/default-location', { signal });
}

// Distance + travel charge from one Pandit Ji to one location
// ({ lat, lng } and/or { pincode }) -- { travel: {...}, free_km, max_km }.
export function getPanditTravelQuote(panditId, { lat, lng, pincode } = {}, { signal } = {}) {
  return get(`/pandits/${encodeURIComponent(panditId)}/travel`, {
    params: { lat: lat ?? undefined, lng: lng ?? undefined, pincode: pincode || undefined },
    signal,
  });
}

// Admin-configured travel bands: { free_km, max_km, bands: [{ up_to_km, charge }] }.
export function getTravelSettings() {
  return get('/settings/travel');
}

// PIN code of the logged-in visitor's default address (or a Pandit Ji's
// own profile PIN) -- { pincode: string | null }.
export function getMyDefaultPincode({ signal } = {}) {
  return get('/me/addresses/default-pincode', { signal });
}

// pincode isn't used as a filter -- a pandit's registered pincode is a
// single point, not a service radius, so exact matching would almost
// always return nobody. City is the reliable signal; pincode is only
// ever shown to the customer as information (see SelectPandit.jsx).
// `location` ({ lat, lng, pincode } of the booking address) makes the API
// add each Pandit Ji's distance/travel charge and put reachable ones first.
export async function fetchAvailablePandits(pujaId, date, timeslot, { city, location, signal } = {}) {
  const serviceMode = getServiceMode();

  // If API mode, call requestJson with params and optional signal
  if (serviceMode === 'api') {
    try {
      const payload = await requestJson('/pandits', {
        method: 'GET',
        // Backend query param is puja_id (snake_case), not pujaId --
        // this mismatch previously meant the real API path silently
        // ignored which puja was selected.
        params: {
          puja_id: pujaId,
          date,
          timeslot,
          city: city || undefined,
          lat: location?.lat ?? undefined,
          lng: location?.lng ?? undefined,
          pincode: location?.pincode || undefined,
        },
        signal,
      });

      // Normalize response shape as before
      const pandits = Array.isArray(payload?.pandits)
        ? payload.pandits
        : Array.isArray(payload?.rows)
        ? payload.rows
        : Array.isArray(payload)
        ? payload
        : [];

      return { date, timeslot, pandits };
    } catch (err) {
      // Rethrow canceled requests so callers can ignore during cleanup
      if (err?.name === 'CanceledError' || err?.isCanceled) {
        throw err;
      }
      console.warn('API pandits failed, falling back to mock', err);
      return fetchAvailablePanditsMock(pujaId, date, timeslot);
    }
  }

  // Supabase mode fallback
  if (serviceMode === 'supabase' && isConfigured) {
    try {
      const rows = await fetchPanditsFromSupabase(pujaId, date, timeslot, city);
      return { date, timeslot, pandits: Array.isArray(rows) ? rows : [] };
    } catch (err) {
      console.warn('Supabase pandits failed, falling back to mock', err);
      return fetchAvailablePanditsMock(pujaId, date, timeslot);
    }
  }

  // Default: mock
  return fetchAvailablePanditsMock(pujaId, date, timeslot);
}

function fetchAvailablePanditsMock(pujaId, date, timeslot) {
  const pandits = [
    { id: 1, name: 'Pandit Rajesh Sharma', languages: ['Hindi', 'English'], experience: 12, rating: 4.9, price: 2100, distanceKm: 2.1 },
    { id: 2, name: 'Pandit Vivek Mishra', languages: ['Hindi'], experience: 9, rating: 4.8, price: 1800, distanceKm: 4.3 },
    { id: 3, name: 'Pandit Dinesh Pathak', languages: ['Hindi', 'Sanskrit'], experience: 15, rating: 4.7, price: 2500, distanceKm: 6.8 },
    { id: 4, name: 'Pandit Gaurav Joshi', languages: ['Hindi', 'English'], experience: 7, rating: 4.6, price: 1600, distanceKm: 1.2 },
  ];

  return new Promise((resolve) => {
    setTimeout(() => resolve({ date, timeslot, pandits }), 300);
  });
}