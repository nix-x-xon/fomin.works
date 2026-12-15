// The landmarks of the city résumé, shared by the page (names, the street plan) and the city model. It imports nothing,
// so reading the page never loads the model.
/* Landmark positions (block centres), label height, preferred camera distance and azimuth. */
export const SITES = {
  about:      { name: 'Main Square', x: -9,  z: 0,   h: 11.5, d: 82,  az: -0.35 },
  ai:         { name: 'Agent Tower', x: 9,   z: -18, h: 49, d: 175, az: -0.8 },
  prediction: { name: 'Signal Box', x: 9,   z: -36, h: 13.5, d: 80,  az: -1.45 },
  images:     { name: 'Atelier', x: 27,  z: -18, h: 11, d: 80,  az: 0.12 },
  data:       { name: 'Lakehouse Works', x: -27, z: -18, h: 13, d: 92,  az: -0.95 },
  tidk:       { name: 'TIDK Offices', x: 9,   z: 0,   h: 24, d: 96,  az: -0.15 },
  logistics:  { name: 'Chart-Ekspres Depot', x: -27, z: 36,  h: 9,  d: 74,  az: 0.32 },
  content:    { name: 'Old Town Copy Desk', x: -45, z: 18,  h: 12, d: 74,  az: -0.75 },
  approach:   { name: 'Site Office', x: -9,  z: 18,  h: 14, d: 84,  az: -0.4 },
  tooling:    { name: 'Harness Workshop', x: 27,  z: 18,  h: 8.5, d: 74,  az: -0.5 },
  tools:      { name: 'Tool Market', x: 45,  z: 0,   h: 10, d: 78,  az: -0.25 },
  contact:    { name: 'Central Station', x: 9,   z: 36,  h: 16, d: 112, az: -0.6 }
};

// Each landmark's model under ./models/ (the courier depot is the one built apart), and the material names the city
// gives a meaning to: warm windows glow and cast no shadow; the depot's hinged parts fold as its awning and its asphalt
// takes the weather. scripts/check-models.mjs holds the committed models to these.
export const modelFile = id => (id === 'logistics' ? 'courier-depot.glb' : `detail-${id}.glb`);
export const MATERIAL_ROLES = { warm: 'Warm apertures', paint: /^Painted /, asphalt: 'Depot asphalt', hinged: /^Hinged / };
