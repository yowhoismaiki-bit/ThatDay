
import { config } from './config.js';

// ========================================
// WALL ORDER
// ========================================

export const wallOrder = [
  'Wall Maria',
  'Wall Rose',
  'Wall Sina'
];

// ========================================
// ECONOMY CONFIGURATION
// ========================================

export const economyConfig = {
  currency: 'Gold',

  paymentIntervalHours: 24,

  rentExemptionLevel: 5,

  debtInterestRate: 0.05,

  evictionDebtThreshold: 15000,

  evictionWall: 'Wall Maria',

  evictionDistrict: 'Shiganshina District',

  evictionDanger: 'Very high'
};

// ========================================
// WALL PROFILES
// ========================================

export const wallProfiles = {
  'Wall Maria': {
    description:
      'The outer frontier. Dangerous, independent and full of opportunity.',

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
    ],

    workMultiplier: 1.3,
    titanRewardMultiplier: 2
  },

  'Wall Rose': {
    description:
      'The middle territory. A balance of trade, security and opportunity.',

    rent: 2000,
    protectionFee: 500,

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
    ],

    workMultiplier: 1.5,
    titanRewardMultiplier: 1.2
  },

  'Wall Sina': {
    description:
      'The inner territory. Wealth, privilege and expensive living.',

    rent: 5000,
    protectionFee: 2000,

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
    ],

    workMultiplier: 2,
    titanRewardMultiplier: 0.5
  }
};

// ========================================
// STARTING LOCATIONS
// ========================================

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

// ========================================
// PLAYER SPAWN
// ========================================

export function randomSpawn(phone = '') {
  const normalizedPhone = String(phone || '')
    .replace(/\D/g, '');

  const ownerNumber = String(config.ownerNumber || '')
    .replace(/\D/g, '');

  if (
    ownerNumber &&
    normalizedPhone === ownerNumber
  ) {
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

// ========================================
// MIGRATION PRICES
// ========================================

export const migrationCosts = {
  'Wall Rose': 12000,
  'Wall Sina': 50000
};

// ========================================
// LEGACY COMPATIBILITY
// ========================================

export const migrationReputation = {
  'Wall Rose': 0,
  'Wall Sina': 0
};

// ========================================
// FOUNDER ECONOMIC PRIVILEGES
// ========================================

export const founderPrivileges = {
  freeMigration: true,
  rentExempt: true,
  protectionFeeExempt: true,
  debtExempt: true,
  evictionExempt: true,
  startingWall: 'Wall Sina',
  startingDistrict: 'Mitras District'
};
