
import { config } from './config.js';

export const wallOrder = [
  'Wall Maria',
  'Wall Rose',
  'Wall Sina'
];

// Wall characteristics and gameplay identity.
export const wallProfiles = {
  'Wall Maria': {
    description: 'The outer frontier. Dangerous, independent and full of opportunity.',
    rent: 0,
    protectionFee: 0,
    titanRisk: 'Very high',
    advantages: [
      'No rent',
      'No protection fees',
      'Higher Titan extermination rewards',
      'More frontier opportunities'
    ],
    disadvantages: [
      'Frequent Titan threats',
      'Possible invasions',
      'Greater risk of losing resources'
    ]
  },

  'Wall Rose': {
    description: 'The middle territory. A balance of trade, security and opportunity.',
    rent: null,
    protectionFee: null,
    titanRisk: 'Moderate',
    advantages: [
      'Better markets and supplies',
      'More trade opportunities',
      'Stable civilian and military work'
    ],
    disadvantages: [
      'Regular rent',
      'Protection fees',
      'Occasional Titan emergencies'
    ]
  },

  'Wall Sina': {
    description: 'The inner territory. Wealth, privilege and expensive living.',
    rent: null,
    protectionFee: null,
    titanRisk: 'Low',
    advantages: [
      'Higher-paying civilian jobs',
      'Exclusive contracts',
      'Elite facilities and opportunities',
      'Higher social status'
    ],
    disadvantages: [
      'Highest living expenses',
      'Rent payments',
      'Mandatory protection fees'
    ]
  }
};

// New players normally begin in Wall Maria.
export const startingPlaces = [
  {
    wall: 'Wall Maria',
    district: 'Shiganshina District',
    danger: 'High'
  },
  {
    wall: 'Wall Maria',
    district: 'Shiganshina Outskirts',
    danger: 'Very high'
  },
  {
    wall: 'Wall Maria',
    district: 'Southern Refugee Quarter',
    danger: 'Very high'
  },
  {
    wall: 'Wall Maria',
    district: 'Northern Farmland',
    danger: 'High'
  }
];

// The founder always starts in Wall Sina.
export function randomSpawn(phone = '') {
  const normalizedPhone = String(phone).replace(/\D/g, '');
  const ownerNumber = String(config.ownerNumber || '').replace(/\D/g, '');

  if (ownerNumber && normalizedPhone === ownerNumber) {
    return {
      wall: 'Wall Sina',
      district: 'Mitras District',
      danger: 'Low'
    };
  }

  return startingPlaces[
    Math.floor(Math.random() * startingPlaces.length)
  ];
}

// Existing migration prices are retained for now.
// These can be balanced later.
export const migrationCosts = {
  'Wall Rose': 12000,
  'Wall Sina': 50000
};

// Kept temporarily for compatibility with existing bot/API imports.
// Migration will be changed to money-only in the relevant files.
export const migrationReputation = {
  'Wall Rose': 0,
  'Wall Sina': 0
};
