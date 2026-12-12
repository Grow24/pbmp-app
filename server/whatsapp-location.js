/** WhatsApp location request and pin, using only coordinates the user shared. */

export function readStoredPin(place) {
  if (place?.latitude == null || place?.longitude == null || place.latitude === '' || place.longitude === '') return null
  return readSharedLocation({
    latitude: place.latitude,
    longitude: place.longitude,
    name: place.name || '',
    address: place.address || '',
  })
}

export function readSharedLocation(location) {
  const latitude = Number(location?.latitude)
  const longitude = Number(location?.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null
  return {
    latitude,
    longitude,
    name: String(location?.name || '').trim().slice(0, 180),
    address: String(location?.address || '').trim().slice(0, 240),
  }
}

export function locationMessage(pin) {
  const location = {
    latitude: pin.latitude,
    longitude: pin.longitude,
    name: pin.name || 'Shared location',
  }
  if (pin.address) location.address = pin.address
  return { type: 'location', location }
}

export function locationRequestMessage() {
  return {
    label: 'Location request',
    interactive: {
      type: 'location_request_message',
      body: { text: 'Share your location. PBMP will send that same pin back.' },
      action: { name: 'send_location' },
    },
  }
}

export function wantsStoredLocation(text) {
  const value = String(text || '').trim().toLowerCase()
  return ['my location', 'show location', 'show my location'].includes(value)
}

export function wantsLocationRequest(choice, text) {
  if (String(choice || '') === 'share_location') return true
  const value = String(text || '').trim().toLowerCase()
  return ['location', 'share location', 'map'].includes(value)
}

export async function saveWhatsAppLocation(pool, sender, pin) {
  const clean = String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80) || 'whatsapp'
  await pool.query(
    `INSERT INTO whatsapp_locations (sender, latitude, longitude, name, address)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       latitude = VALUES(latitude),
       longitude = VALUES(longitude),
       name = VALUES(name),
       address = VALUES(address)`,
    [clean, pin.latitude, pin.longitude, pin.name || '', pin.address || ''],
  )
}

export async function loadWhatsAppLocation(pool, sender) {
  const clean = String(sender || '').replace(/[^\w.+-]/g, '').slice(0, 80)
  if (!clean) return null
  const [rows] = await pool.query(
    'SELECT latitude, longitude, name, address FROM whatsapp_locations WHERE sender = ? LIMIT 1',
    [clean],
  )
  if (!rows.length) return null
  return readSharedLocation(rows[0])
}
