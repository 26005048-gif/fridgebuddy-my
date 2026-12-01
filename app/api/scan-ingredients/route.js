import { NextResponse } from 'next/server';
import { ilmuChat, parseJsonFromLLM } from '@/lib/ilmu';
import { addDays } from '@/lib/fridge';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Shelf-life in days per category — used to compute expiry from today
const SHELF = {
  'Meat & Seafood': 2,
  'Vegetables': 3,
  'Eggs, Tofu & Dairy': 5,
  'Carbs & Staples': 5,
  'Sauces & Aromatics': 30,
  'Others': 5,
};

const VALID_CATEGORIES = Object.keys(SHELF);

export async function POST(req) {
  try {
    const { imageBase64, imageMime } = await req.json();
    if (!imageBase64) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 });
    }

    const today = new Date().toISOString().slice(0, 10);

    const content = await ilmuChat({
      temperature: 0.2,
      maxTokens: 1500,
      vision: true,
      messages: [
        {
          role: 'system',
          content:
            'You are a vision assistant for a Malaysian fridge-management app. Extract every edible food item from a grocery receipt (e.g. Lotus\'s, Jaya Grocer, 99 Speedmart) or a fridge photo. Respond with ONLY valid JSON, no prose.',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                `Today is ${today}. List every edible food item visible in this image. ` +
                'Ignore non-food items (receipt paper, cleaning products, toiletries). ' +
                'For each item return: name (in English, clean it up), category (one of exactly: ' +
                VALID_CATEGORIES.join(', ') +
                '), and expiryDaysFromToday (integer estimate: meat/seafood=2, leafy vegetables=3, eggs/tofu/dairy=5, bread/staples=5, canned goods/sauces=30). ' +
                'If quantity is visible include it as a string. Respond as JSON: ' +
                '{"items":[{"name":"...","category":"...","expiryDaysFromToday":2,"quantity":"1 pack"}]}',
            },
            {
              type: 'image_url',
              image_url: { url: `data:${imageMime || 'image/jpeg'};base64,${imageBase64}` },
            },
          ],
        },
      ],
    });

    const parsed = parseJsonFromLLM(content);
    const items = (Array.isArray(parsed) ? parsed : parsed.items || [])
      .filter((it) => it && it.name)
      .map((it) => {
        const category = VALID_CATEGORIES.includes(it.category) ? it.category : 'Others';
        const days = Math.max(0, Math.min(365, Number(it.expiryDaysFromToday) || SHELF[category]));
        return {
          name: String(it.name).slice(0, 60),
          category,
          expiry: addDays(new Date(), days),
          quantity: it.quantity ? String(it.quantity).slice(0, 30) : undefined,
        };
      });

    return NextResponse.json({ items });
  } catch (err) {
    console.error('scan-ingredients error:', err);
    return NextResponse.json({ error: err.message || 'Failed to scan image' }, { status: 500 });
  }
}
