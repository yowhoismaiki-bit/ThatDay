export const startingPlaces = [
  { wall: 'Wall Maria', district: 'Shiganshina District', danger: 'High' },
  { wall: 'Wall Maria', district: 'Shiganshina Outskirts', danger: 'Very high' },
  { wall: 'Wall Maria', district: 'Southern Refugee Quarter', danger: 'Very high' },
  { wall: 'Wall Maria', district: 'Northern Farmland', danger: 'High' }
];

export function randomSpawn() {
  return startingPlaces[Math.floor(Math.random() * startingPlaces.length)];
}

export const wallOrder = ['Wall Maria', 'Wall Rose', 'Wall Sina'];
export const migrationCosts = { 'Wall Rose': 12000, 'Wall Sina': 50000 };
export const migrationReputation = { 'Wall Rose': 30, 'Wall Sina': 100 };
