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

const CUISINE_TEXT = {
  malaysian: 'MALAYSIAN: a mix of Malaysian styles — mamak, kampung, Nyonya or hawker classics are all fine.',
  malay: 'MALAY cuisine: kampung-style dishes — sambal, gulai, asam pedas, masak lemak, goreng styles, with kicap manis, belacan, santan flavours.',
  chinese: 'CHINESE (Malaysian Chinese home-style): stir-fries, steamed dishes, soups, fried rice/noodles — garlic, ginger, soy sauce, oyster sauce, sesame oil flavours.',
  indian: 'INDIAN (Malaysian Indian home-style): curries, dhal, thosai-style, masala, tandoori-flavour pan dishes — curry powder, turmeric, cumin, chili, coconut milk flavours.',
  western: 'WESTERN (budget student-friendly): pasta, grilled/pan-seared proteins, bakes, soups, sandwiches — olive oil, black pepper, cheese, simple seasoning.',
};

export async function POST(req) {
  try {
    const { ingredients, equipment, style, styles, cuisine } = await req.json();

    // styles (array) is the new multi-select; fall back to old single style for compatibility
    const selectedStyles = Array.isArray(styles) && styles.length > 0
      ? styles
      : [typeof style === 'string' && style ? style : 'family'];

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
      return NextResponse.json({ error: 'Select at least one ingredient' }, { status: 400 });
    }

    if (!process.env.ILMU_API_KEY) {
      return NextResponse.json({ recipes: fallbackRecipes(ingredients, equipment, style), fallback: true });
    }

    const ingredientList = ingredients
      .map((i) => `${i.name} (${i.daysLeft} days left before expiry)`)
      .join(', ');

    const cuisineLine = (CUISINE_TEXT[cuisine] || CUISINE_TEXT.malaysian);
    const styleLine = selectedStyles
      .map((s) => STYLE_TEXT[s] || null)
      .filter(Boolean)
      .join(' AND ') || 'Normal home-cooked style.';

    const content = await ilmuChat({
      temperature: 0.9,
      maxTokens: 2500,
      messages: [
        {
          role: 'system',
          content:
            'You are a versatile Malaysian home-cooking AI chef for a food-waste-reduction app. You create recipes across Malay, Chinese, Indian, Western and general Malaysian styles, adapted to whatever equipment the user has. Be creative and vary dishes between requests. Respond with ONLY valid JSON, no prose.',
        },
        {
          role: 'user',
          content:
            `Create 2 recipes that use up these fridge ingredients: ${ingredientList}.\n\n` +
            `IMPORTANT: where reasonably possible, COMBINE MULTIPLE of the selected ingredients into the SAME dish (e.g. fish + vegetables + egg in one meal) rather than featuring only one ingredient. Use as many of the listed ingredients as each dish sensibly allows.\n\n` +
            `Cuisine: ${cuisineLine}\n\n` +
            `Equipment constraint (STRICT — every instruction step must respect it): ${EQUIPMENT_TEXT[equipment] || EQUIPMENT_TEXT['full-kitchen']}.\n` +
            `Cooking style & dietary requirements (STRICT — all must be respected simultaneously): ${styleLine}\n\n` +
            'Prioritise ingredients closest to expiry. Common pantry staples (rice, oil, salt, sugar, chili, soy sauce) may be assumed available but list them in pantryStaplesNeeded.\n\n' +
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

// ---------------------------------------------------------------------------
// Offline fallback so the demo works without an API key.
// Ingredient-aware: matches protein/vegetable/staple keywords to suitable
// Malaysian dishes, rotates through a pool so results don't repeat.
// ---------------------------------------------------------------------------

// keyword -> dish pool per equipment. Each dish: title + steps.
function dishPool() {
  return {
    fish: {
      'full-kitchen': [
        { title: 'Ikan Goreng Kicap', steps: ['Rub fish with salt, turmeric and a little flour.', 'Deep-fry or pan-fry the fish until crispy and golden.', 'Sliced onion and chili, soak in kicap manis as a dipping sauce.', 'Serve hot with rice.'] },
        { title: 'Asam Pedas Fish', steps: ['Blend onion, garlic, chili and belacan.', 'Sauté the paste in a pot until fragrant.', 'Add tamarind juice, water and bring to a boil.', 'Slip in the fish and simmer 8 minutes until cooked.', 'Add okra/tomato, season with salt and sugar.'] },
        { title: 'Steamed Fish with Ginger Soy', steps: ['Place fish on a heatproof plate with ginger strips.', 'Steam over high heat 8–10 minutes.', 'Pour off excess liquid, top with spring onion.', 'Drizzle hot oil and a mix of soy sauce + kicap manis over the fish.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Fish Congee', steps: ['Rinse rice with extra water (1:6 ratio) in the pot.', 'Add ginger slices and the fish fillets on top.', 'Press cook; once done, stir and mash the fish into the porridge.', 'Season with kicap manis, pepper and sesame oil if available.'] },
        { title: 'One-Pot Fish Rice (Rice Cooker)', steps: ['Rinse rice in the cooker pot with normal water level.', 'Lay fish pieces on top with ginger and tomato wedges.', 'Drizzle kicap manis, oil, salt and white pepper.', 'Press cook; fluff and mix when done, rest 5 minutes.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Sambal Fish Fillet', steps: ['Coat fish fillets in a mix of sambal paste, salt and oil.', 'Air fry 180°C for 10–12 minutes, flip halfway.', 'Serve with rice or bread.'] },
        { title: 'Microwave Steamed-Style Fish', steps: ['Place fish in a microwave-safe dish with ginger and a splash of kicap manis.', 'Cover and microwave on medium for 3–4 minutes.', 'Rest 1 minute, top with spring onion and a drizzle of hot oil.'] },
      ],
    },
    chicken: {
      'full-kitchen': [
        { title: 'Ayam Goreng Berlada', steps: ['Season chicken with salt, turmeric and pepper; fry until cooked and golden.', 'In a wok, sauté sliced onion, garlic and bird\'s eye chili.', 'Toss the fried chicken in the sambal until coated.', 'Serve with hot rice and cucumber.'] },
        { title: 'Kari Ayam Simple', steps: ['Sauté curry paste (or curry powder + garlic + onion) in oil.', 'Add chicken pieces and coat well.', 'Pour in coconut milk or water, simmer 20 minutes.', 'Add potatoes if available; season and simmer until tender.'] },
        { title: 'Hainanese-Style Chicken Rice', steps: ['Boil chicken with ginger and garlic; keep the broth.', 'Fry rice briefly with garlic and chicken fat, then cook with broth.', 'Shred the chicken; serve over rice with chili sauce and cucumber.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Hainan Chicken Rice', steps: ['Rinse rice in the pot; add ginger slices and a pinch of salt.', 'Place chicken thigh pieces on top of the rice.', 'Press cook; the chicken steams as the rice cooks.', 'Shred the chicken, mix into rice with kicap manis and pepper.'] },
        { title: 'Rice Cooker Soy Sauce Chicken', steps: ['Place chicken in the pot with kicap manis, oyster sauce, garlic and ginger.', 'Press cook and let everything steam together.', 'Shred or chop, spoon the sauce over, serve with rice cooked in the same pot.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Ayam Kunyit', steps: ['Marinate chicken with turmeric, salt, pepper and oil (10 min if possible).', 'Air fry 180°C for 15 minutes, flip halfway.', 'Toss with sautéed (or microwaved) onion and chili.'] },
        { title: 'Air Fryer Honey Soy Chicken Wings', steps: ['Marinate wings with honey, kicap manis, garlic and pepper.', 'Air fry 180°C for 12–15 minutes, flipping once.', 'Glaze with the leftover marinade in the last 2 minutes.'] },
      ],
    },
    egg: {
      'full-kitchen': [
        { title: 'Telur Dadar Cili', steps: ['Beat eggs with sliced chili, onion and a pinch of salt.', 'Fry in hot oil until puffy and golden on both sides.', 'Serve with kicap manis and rice.'] },
        { title: 'Telur Bungkus (Egg Wrap)', steps: ['Beat eggs with salt and pepper.', 'Pour into a hot oiled pan, add filling in the centre.', 'Fold the edges over to wrap; flip to seal.', 'Serve whole with rice or bread.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Steamed Egg Custard (Chawanmushi MY Style)', steps: ['Beat eggs with water (1:1.5), salt and white pepper.', 'Pour into a heatproof bowl, place on a rack or directly into the pot with water.', 'Cook/steam until just set (about 10 minutes).', 'Top with kicap manis and spring onion.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Egg Muffin Cups', steps: ['Beat eggs with chopped vegetables, salt and pepper.', 'Pour into greased muffin tins or ramekins.', 'Air fry 160°C for 8–10 minutes until set.', 'Pop out and eat warm.'] },
      ],
    },
    tofu: {
      'full-kitchen': [
        { title: 'Taugeh Tofu Stir-Fry', steps: ['Pan-fry tofu cubes until golden; set aside.', 'Stir-fry garlic and bean sprouts 1 minute on high heat.', 'Return tofu, add kicap manis and white pepper; toss 30 seconds.', 'Serve immediately with rice.'] },
        { title: 'Mapo-Style Tofu', steps: ['Fry garlic, chili and sambal paste in oil.', 'Add tofu cubes and a splash of water; simmer 5 minutes.', 'Season with kicap manis; thicken with a little cornstarch water.', 'Top with spring onion.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Mapo Tofu Rice', steps: ['Rinse rice in the pot with normal water.', 'Mix cubed tofu with sambal paste, kicap manis and oil; pour over rice.', 'Press cook; stir everything together when done.', 'Rest 5 minutes and top with spring onion if available.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Crispy Tofu Bites', steps: ['Press tofu dry, cube, and toss with oil, salt and cornstarch.', 'Air fry 190°C for 12 minutes until crispy.', 'Dip in kicap manis + chili sauce.'] },
      ],
    },
    noodle: {
      'full-kitchen': [
        { title: 'Mee Goreng Mamak', steps: ['Boil noodles 1 minute, drain.', 'Sauté garlic, onion and sambal; add egg if available.', 'Toss in noodles with kicap manis, sweet soy and a splash of water.', 'Add bean sprouts last; season and serve with lime.'] },
        { title: 'Kuey Teow Goreng', steps: ['High heat, oil, garlic; add protein and cook through.', 'Add kuey teow, kicap manis, light soy and pepper; toss 2 minutes.', 'Push aside, scramble an egg, mix everything with bean sprouts.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Braised Noodles', steps: ['Place drained noodles in the pot with a little water.', 'Add kicap manis, oyster sauce, garlic and any protein/veg.', 'Press cook for one cycle; stir halfway through.', 'Serve straight from the pot.'] },
      ],
      'air-fryer': [
        { title: 'Dry-Style Microwave Mee Goreng', steps: ['Soak noodles in hot water 3 minutes; drain well.', 'Mix with kicap manis, oil, chili and seasonings.', 'Microwave 1 minute; toss and microwave 30 seconds more.'] },
      ],
    },
    rice: {
      'full-kitchen': [
        { title: 'Nasi Goreng Kampung', steps: ['Sauté pounded garlic, onion and chili in oil.', 'Add any protein and cook through.', 'Add rice, kicap manis and salt; fry on high heat 3 minutes.', 'Top with a fried egg and serve.'] },
        { title: 'Nasi Pattaya', steps: ['Fry rice with ingredients and kicap manis; set aside.', 'Beat eggs with salt; pour into a hot pan as a thin omelette.', 'Place rice in the centre and wrap the egg around it.', 'Serve with chili sauce.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Mixed Rice (Fanfan)', steps: ['Rinse rice; add normal water.', 'Layer chopped expiring vegetables and protein on top.', 'Drizzle kicap manis, oyster sauce, oil and salt.', 'Press cook; mix well when done and rest 5 minutes.'] },
      ],
      'air-fryer': [
        { title: 'Crispy Rice Paper / Fried Rice Bites', steps: ['Mix cold rice with egg, kicap manis and chopped veg.', 'Press into small patties.', 'Air fry 190°C for 10 minutes until crisp edges; flip halfway.'] },
      ],
    },
    veg: {
      'full-kitchen': [
        { title: 'Sayur Goreng Kampung', steps: ['Heat oil; fry garlic and onion until fragrant.', 'Add hard veg first, leafy veg last; toss on high heat.', 'Season with kicap manis, salt and pepper.', 'Serve with rice and sambal.'] },
        { title: 'Stir-Fried Veg with Oyster Sauce', steps: ['Blanch vegetables 30 seconds in boiling water; drain.', 'Sauté garlic in oil, return vegetables.', 'Add oyster sauce and a splash of water; toss 1 minute.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Veggie Rice Bowl', steps: ['Chop vegetables and layer over rinsed rice and water.', 'Drizzle oyster sauce, kicap manis, oil and pepper.', 'Press cook; stir through when done.', 'Add a beaten egg in the last 5 minutes if available.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Roasted Veg', steps: ['Chop vegetables, toss with oil, salt and pepper.', 'Air fry 180°C for 10–12 minutes, shake halfway.', 'Finish with kicap manis drizzle.'] },
      ],
    },
    generic: {
      'full-kitchen': [
        { title: 'Goreng Campur (Everything Fried)', steps: ['Heat oil in a wok; sauté garlic and onion.', 'Add proteins first, then vegetables; cook through.', 'Season with kicap manis, salt and chili; toss well.', 'Serve with rice or bread.'] },
        { title: 'Sos Telur Masak', steps: ['Fry garlic, onion and chili until fragrant.', 'Add water, kicap manis, oyster sauce and a little cornstarch to thicken.', 'Simmer any vegetables/protein in the sauce 5 minutes.', 'Serve with rice.'] },
      ],
      'rice-cooker': [
        { title: 'Rice Cooker Everything-on-Top Rice', steps: ['Rinse rice with normal water.', 'Layer all expiring ingredients on top.', 'Add kicap manis, oil and salt; press cook.', 'Mix, rest 5 minutes, eat straight from the pot.'] },
      ],
      'air-fryer': [
        { title: 'Air Fryer Mixed Grill Plate', steps: ['Season everything with oil, salt, pepper and kicap manis.', 'Air fry 180°C for 10–15 minutes depending on thickness.', 'Serve with microwave-warmed rice or bread.'] },
      ],
    },
  };
}

function pickDishes(ingredients, equipment, usedTitles) {
  const text = ingredients.map((i) => i.name.toLowerCase()).join(' ');
  const pool = dishPool();

  // Prioritise the most specific matching keyword group
  const priority = [
    ['fish', /fish|ikan|sardine|tuna|salmon|prawn|udang|shrimp|seafood/],
    ['chicken', /chicken|ayam|beef|daging|minced/],
    ['egg', /egg|telur/],
    ['tofu', /tofu|tau/],
    ['noodle', /noodle|mee|kuey|mi\b|pasta/],
    ['veg', /kangkung|sawi|cabbage|bok choy|carrot|broccoli|bean sprout|tomato|sayur|vegetable|kubis/],
    ['rice', /rice|nasi/],
  ];

  let group = 'generic';
  for (const [name, re] of priority) {
    if (re.test(text)) { group = name; break; }
  }

  const dishes = (pool[group] && pool[group][equipment]) || pool.generic[equipment] || pool.generic['full-kitchen'];
  const fresh = dishes.filter((d) => !usedTitles.has(d.title));
  const usable = fresh.length > 0 ? fresh : dishes;
  // Rotate deterministically by ingredient count so repeated clicks vary
  const offset = ingredients.length % usable.length;
  return [usable[offset % usable.length], usable[(offset + 1) % usable.length]];
}

function fallbackRecipes(ingredients, equipment, style) {
  const eqText = {
    'full-kitchen': 'Wok + stove',
    'rice-cooker': 'Rice cooker only',
    'air-fryer': 'Air fryer / microwave only',
  }[equipment] || 'Wok + stove';

  const stylePrefix = { quick: '10-Min ', family: 'Family ', halal: '' }[style] || '';

  // Track titles used in this session so repeated requests rotate dishes
  if (!globalThis.__fbUsedTitles) globalThis.__fbUsedTitles = new Set();
  const usedTitles = globalThis.__fbUsedTitles;

  const picked = pickDishes(ingredients, equipment, usedTitles);
  picked.forEach((d) => usedTitles.add(d.title));
  if (usedTitles.size > 40) usedTitles.clear(); // reset after a while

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
