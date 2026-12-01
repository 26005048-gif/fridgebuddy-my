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

export async function POST(req) {
  try {
    const { ingredients, equipment, style } = await req.json();

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      return NextResponse.json({ error: 'Select at least one ingredient' }, { status: 400 });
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
