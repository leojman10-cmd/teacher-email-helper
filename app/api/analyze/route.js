import { NextResponse } from 'next/server';

export const maxDuration = 60;

const SYSTEM_PROMPT = `You are a nutrition expert analyzing a photo of food.
Estimate the nutrition of the ENTIRE portion visible in the photo.
If the user provides extra details about the food, treat them as the source of truth
(they may correct what the dish is, note hidden ingredients, or specify portion size).

Respond ONLY with a JSON object in exactly this shape:
{"is_food": boolean, "name": string, "calories": number, "protein_g": number, "carbs_g": number, "fat_g": number}

Rules:
- "is_food" is false only if there is clearly no food or drink in the image AND the user details don't describe any food.
- "name" is a short, human-friendly dish name (e.g. "Chicken Caesar Salad"), max 6 words.
- All nutrition numbers are integers for the whole visible portion.
- If unsure, give your best realistic estimate rather than refusing.`;

export async function POST(req) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Server is missing the OPENAI_API_KEY environment variable.' },
      { status: 500 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const { image, details } = body || {};
  if (typeof image !== 'string' || !image.startsWith('data:image/')) {
    return NextResponse.json({ error: 'A photo is required.' }, { status: 400 });
  }

  const userText = details
    ? `Details from the user about this food: "${String(details).slice(0, 500)}"`
    : 'No extra details provided — estimate from the photo alone.';

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        max_tokens: 300,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: userText },
              { type: 'image_url', image_url: { url: image, detail: 'low' } },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = errBody?.error?.message || `OpenAI request failed (${res.status})`;
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    const data = await res.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');

    return NextResponse.json({
      is_food: Boolean(parsed.is_food),
      name: String(parsed.name || 'Unknown food').slice(0, 60),
      calories: Math.max(0, Math.round(Number(parsed.calories) || 0)),
      protein_g: Math.max(0, Math.round(Number(parsed.protein_g) || 0)),
      carbs_g: Math.max(0, Math.round(Number(parsed.carbs_g) || 0)),
      fat_g: Math.max(0, Math.round(Number(parsed.fat_g) || 0)),
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not analyze the photo. Please try again.' },
      { status: 502 }
    );
  }
}
