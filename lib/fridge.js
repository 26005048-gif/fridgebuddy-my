// Shelf-life defaults (days from purchase) by category
export const SHELF_LIFE = {
  'Meat & Seafood': 2,
  'Vegetables': 3,
  'Eggs, Tofu & Dairy': 5,
  'Carbs & Staples': 5,
  'Sauces & Aromatics': 30,
};

export const CATEGORIES = [
  {
    name: 'Meat & Seafood',
    emoji: '🥩',
    items: ['Chicken Breast', 'Chicken Thigh', 'Minced Beef', 'Prawns', 'Fish Fillet', 'Canned Sardines', 'Canned Tuna'],
  },
  {
    name: 'Vegetables',
    emoji: '🥬',
    items: ['Kangkung', 'Sawi', 'Cabbage', 'Bok Choy', 'Carrots', 'Broccoli', 'Bean Sprouts', 'Tomatoes'],
  },
  {
    name: 'Eggs, Tofu & Dairy',
    emoji: '🥚',
    items: ['Eggs', 'Silken Tofu', 'Firm Tofu', 'Cheese Slices', 'Fresh Milk', 'Butter'],
  },
  {
    name: 'Carbs & Staples',
    emoji: '🍚',
    items: ['Leftover Rice', 'Instant Noodles', 'Yellow Mee', 'Kuey Teow', 'Gardenia Bread', 'Potatoes'],
  },
  {
    name: 'Sauces & Aromatics',
    emoji: '🌶️',
    items: ['Garlic', 'Onion', 'Chili Padi', 'Sambal Paste', 'Kicap Manis', 'Oyster Sauce'],
  },
];

// Per-item overrides (shelf life in days from today when added)
const ITEM_OVERRIDES = {
  'Canned Sardines': 30,
  'Canned Tuna': 30,
  'Leftover Rice': 1,
  'Instant Noodles': 30,
  'Kicap Manis': 30,
  'Oyster Sauce': 30,
  'Sambal Paste': 14,
  'Garlic': 14,
  'Onion': 10,
  'Potatoes': 14,
  'Fresh Milk': 5,
  'Butter': 30,
  'Cheese Slices': 14,
};

export function expiryDateForItem(category, item) {
  const days = ITEM_OVERRIDES[item] ?? SHELF_LIFE[category] ?? 5;
  return addDays(new Date(), days);
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysLeft(expiryDate) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDate + 'T00:00:00');
  return Math.round((exp - today) / 86400000);
}

export function urgencyLevel(days) {
  if (days <= 1) return 'red'; // today/tomorrow or expired
  if (days <= 3) return 'amber';
  return 'green';
}

export const URGENCY_STYLES = {
  red: 'bg-red-100 text-red-700 border-red-300',
  amber: 'bg-amber-100 text-amber-700 border-amber-300',
  green: 'bg-emerald-100 text-emerald-700 border-emerald-300',
};

export const URGENCY_LABELS = {
  red: 'Expiring Today/Tomorrow',
  amber: 'Expiring Soon',
  green: 'Fresh',
};

export const EQUIPMENT_OPTIONS = [
  { id: 'full-kitchen', label: 'Full Kitchen (Stove & Wok)', emoji: '🍳' },
  { id: 'rice-cooker', label: 'Rice Cooker Only', emoji: '🍚' },
  { id: 'air-fryer', label: 'Air Fryer / Microwave Only', emoji: '🔥' },
];

export const STYLE_OPTIONS = [
  { id: 'quick', label: 'Student 10-Min Quick Fix', emoji: '⚡' },
  { id: 'family', label: 'Malaysian Family Home-Cooked', emoji: '👨‍👩‍👧' },
  { id: 'halal', label: 'Halal-Friendly', emoji: '☪️' },
];

export const CUISINE_OPTIONS = [
  { id: 'malaysian', label: 'Malaysian Mix', emoji: '🇲🇾' },
  { id: 'malay', label: 'Malay', emoji: '🍛' },
  { id: 'chinese', label: 'Chinese', emoji: '🥡' },
  { id: 'indian', label: 'Indian', emoji: '🌶️' },
  { id: 'western', label: 'Western', emoji: '🍝' },
];

let idCounter = 0;
export function makeItem(name, expiry, category = 'Others') {
  return {
    id: `${Date.now()}-${idCounter++}`,
    name,
    category,
    expiry, // YYYY-MM-DD
  };
}

export function sampleItems() {
  return [
    makeItem('Chicken Thigh', addDays(new Date(), 0), 'Meat & Seafood'),
    makeItem('Kangkung', addDays(new Date(), 1), 'Vegetables'),
    makeItem('Firm Tofu', addDays(new Date(), 3), 'Eggs, Tofu & Dairy'),
    makeItem('Leftover Rice', addDays(new Date(), 6), 'Carbs & Staples'),
  ];
}
