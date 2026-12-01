import { NextResponse } from 'next/server';
import { ilmuChat, parseJsonFromLLM } from '@/lib/ilmu';

export const runtime = 'nodejs';
export const maxDuration = 90;

const EQUIPMENT_TEXT = {
  'full-kitchen': 'a FULL KITCHEN (stove and wok available)',
  'rice-cooker': 'a RICE COOKER ONLY — every single cooking step must be doable using only a rice cooker (one-pot hostel cooking). No stove, no oven, no microwave.',
  'air-fryer': 'an AIR FRYER or MICROWAVE ONLY — every cooking step must use only an air fryer and/or microwave. No stove, no wok, no rice cooker.',
};

const STYLE_TEXT = {
  quick: 'STUDENT 10-MIN QUICK FIX: recipes must take 15 minutes or less, minimal cleanup, cheap pantry staples only.',
  family: 'MALAYSIAN FAMILY HOME-COOKED: comforting Malaysian family meals, normal prep time is fine.',
  halal: 'HALAL-FRIENDLY: no pork, no lard, no alcohol. Use halal-certified or plant-based substitutes where relevant.',
};

// Offline fallback so the demo works without an API key.
// Picks 2 Malaysian recipes from templates, matching equipment constraints.
function fallbackRecipes(ingredients, equipment, style) {
  const eqText = {
    'full-kitchen': 'Wok + stove',
    'rice-cooker': 'Rice cooker only',
    'air-fryer': 'Air fryer / microwave only',
  }[equipment] || 'Wok + stove';

  const templates = {
    'full-kitchen': [
      {
        title: 'Nasi Goreng Kampung Express',
        steps: [
          'Heat oil in a wok over medium-high flame.',
          'Pound or chop garlic, onion and chili, then stir-fry until fragrant.',
          'Add the expiring ingredients (meat/veg first) and cook until done.',
          'Push everything aside, scramble an egg in the wok if available.',
          'Add rice, kicap manis and salt; toss on high heat for 3 minutes.',
          'Serve hot.',
        ],
      },
      {
        title: 'Mee Goreng Mamak Style',
        steps: [
          'Boil yellow mee for 1 minute, drain.',
          'Stir-fry garlic and onion in the wok until golden.',
          'Add expiring protein/vegetables and toss for 2 minutes.',
          'Add mee, kicap manis, a pinch of sugar and chili; toss 3 minutes.',
          'Plate up and enjoy.',
        ],
      },
    ],
    'rice-cooker': [
      {
        title: 'Rice Cooker One-Pot Chicken Rice',
        steps: [
          'Rinse rice in the rice cooker pot and add water as normal.',
          'Place expiring meat and vegetables on top of the rice.',
          'Drizzle kicap manis, oil and a pinch of salt over everything.',
          'Close the lid and press cook — wait for it to finish.',
          'Fluff the rice, mix everything and rest 5 minutes before eating.',
        ],
      },
      {
        title: 'Rice Cooker Tomato Egg Rice Bowl',
        steps: [
          'Add rice and water to the rice cooker pot.',
          'Add chopped expiring vegetables and tomatoes on top.',
          'Cook until the rice is done.',
          'In the last 5 minutes (rice still hot), stir in beaten eggs and close the lid — residual heat cooks the egg.',
          'Season with kicap manis and pepper, then mix well.',
        ],
      },
    ],
    'air-fryer': [
      {
        title: 'Air Fryer Ayam Goreng Kunyit',
        steps: [
          'Marinate expiring meat with turmeric, salt, pepper and a little oil.',
          'Air fry at 180°C for 12–15 minutes, flipping halfway.',
          'Microwave the vegetables for 1–2 minutes until just tender.',
          'Toss everything with kicap manis and serve with rice.',
        ],
      },
      {
        title: 'Microwave Cheesy Mee Goreng Cup',
        steps: [
          'Soak yellow mee or instant noodles in hot water for 3 minutes, then drain.',
          'Mix in expiring vegetables and microwave 1 minute.',
          'Season with kicap manis and chili; top with cheese slices.',
          'Microwave 30 seconds until the cheese melts.',
        ],
      },
    ],
  };

  const stylePrefix = {
    quick: '10-Min ',
    family: 'Family ',
    halal: '',
  }[style] || '';

  const picked = templates[equipment] || templates['full-kitchen'];
  const expiring = ingredients.slice(0, 2).map((i) => i.name);
  const savings = Math.min(25, 2.5 + ingredients.length * 1.5);
  const waste = Math.min(2.5, 0.15 + ingredients.length * 0.12);

  return picked.map((t) => ({
    title: stylePrefix + t.title,
    prepTime: style === 'quick' ? '10 minutes' : '25 minutes',
    equipmentUsed: eqText,
    usedExpiringItems: expiring,
    pantryStaplesNeeded: ['Rice/noodles', 'Kicap manis', 'Cooking oil', 'Salt', 'Chili'],
    estimatedSavingsRM: Math.round(savings * 100) / 100,
    estimatedWasteSavedKg: Math.round(waste * 100) / 100,
    instructions: t.steps,
    fallback: true,
  }));
}

export async function POST(req) {
  try {
    const { ingredients, equipment, style } = await req.json();

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      return NextResponse.json({ error: 'Select at least one ingredient' }, { status: 400 });
    }

    if (!process.env.ILMU_API_KEY) {
      return NextResponse.json({ recipes: fallbackRecipes(ingredients, equipment, style) });
    }

    const ingredientList = ingredients
      .map((i) => `${i.name} (${i.daysLeft} days left before expiry)`)
      .join(', ');

    const content = await ilmuChat({
      temperature: 0.7,
      maxTokens: 2500,
      messages: [
        {
          role: 'system',
          content:
            'You are a Malaysian home-cooking AI chef for a food-waste-reduction app. You create authentic Malaysian recipes (e.g. nasi goreng, mee goreng, telur dadar, sayur campur, ikan goreng, sambal dishes) adapted to whatever equipment the user has. Respond with ONLY valid JSON, no prose.',
        },
        {
          role: 'user',
          content:
            `Create 2 Malaysian recipes that use up these fridge ingredients: ${ingredientList}.\n\n` +
            `Equipment constraint (STRICT — every instruction step must respect it): ${EQUIPMENT_TEXT[equipment] || EQUIPMENT_TEXT['full-kitchen']}.\n` +
            `Cooking style: ${STYLE_TEXT[style] || STYLE_TEXT['family']}.\n\n` +
            'Prioritise ingredients closest to expiry. Common Malaysian pantry staples (rice, kicap manis, oil, salt, sugar, chili) may be assumed available but list them in pantryStaplesNeeded.\n\n' +
            'For each recipe estimate: estimatedSavingsRM (Ringgit Malaysia saved by not throwing these items away, realistic number) and estimatedWasteSavedKg (kg of food waste avoided, realistic number).\n\n' +
            'Respond as JSON: {"recipes":[{"title":"...","prepTime":"...","equipmentUsed":"...","usedExpiringItems":["..."],"pantryStaplesNeeded":["..."],"estimatedSavingsRM":5.5,"estimatedWasteSavedKg":0.4,"instructions":["step 1","step 2"]}]}',
        },
      ],
    });

    const parsed = parseJsonFromLLM(content);
    const recipes = (Array.isArray(parsed) ? parsed : parsed.recipes || [])
      .filter((r) => r && r.title)
      .slice(0, 2)
      .map((r) => ({
        title: String(r.title),
        prepTime: String(r.prepTime || ''),
        equipmentUsed: String(r.equipmentUsed || ''),
        usedExpiringItems: Array.isArray(r.usedExpiringItems) ? r.usedExpiringItems.map(String) : [],
        pantryStaplesNeeded: Array.isArray(r.pantryStaplesNeeded) ? r.pantryStaplesNeeded.map(String) : [],
        estimatedSavingsRM: Number(r.estimatedSavingsRM) || 0,
        estimatedWasteSavedKg: Number(r.estimatedWasteSavedKg) || 0,
        instructions: Array.isArray(r.instructions) ? r.instructions.map(String) : [],
      }));

    if (recipes.length === 0) {
      return NextResponse.json({ error: 'AI returned no recipes' }, { status: 500 });
    }

    return NextResponse.json({ recipes });
  } catch (err) {
    console.error('generate-recipes error:', err);
    return NextResponse.json({ error: err.message || 'Failed to generate recipes' }, { status: 500 });
  }
}
