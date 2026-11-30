import type { GeofenceReminder } from '../types';

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function findTriggeredGeofences(
  lat: number,
  lon: number,
  locations: GeofenceReminder[]
): Array<{ reminder: GeofenceReminder; distanceMeters: number }> {
  const now = Date.now();
  const matches: Array<{ reminder: GeofenceReminder; distanceMeters: number }> = [];

  for (const loc of locations) {
    if (!loc.active) continue;
    const distance = haversineDistanceMeters(lat, lon, loc.latitude, loc.longitude);
    if (distance <= loc.radiusMeters) {
      const lastMs = loc.lastTriggeredAt ? Date.parse(loc.lastTriggeredAt) : 0;
      // Avoid spamming the same reminder within 30 minutes
      if (!lastMs || now - lastMs > 30 * 60_000) {
        matches.push({ reminder: loc, distanceMeters: distance });
      }
    }
  }
  return matches;
}
