import { NextResponse } from 'next/server';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { ensureSchema, getD1 } from '@/db';

function detectCategory(note: string) {
  if (/food|lunch|dinner|breakfast|coffee|snack|grocery|groceries|restaurant|cafe|tea|smoothie|mart|supermarket/i.test(note)) return 'Food';
  if (/hotel|flight|uber|ola|taxi|bus|train|metro|fuel|petrol|transport|parking|travel/i.test(note)) return 'Transport';
  if (/gym|health|doctor|pharmacy|medicine|protein|physio/i.test(note)) return 'Health';
  if (/bill|rent|electric|internet|wifi|phone|water|gas/i.test(note)) return 'Bills';
  if (/movie|game|netflix|spotify|concert|entertainment/i.test(note)) return 'Entertainment';
  if (/shop|clothes|amazon|shoes|book/i.test(note)) return 'Shopping';
  return 'Other';
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const body = (await request.json()) as {
    imageDataUrl?: string;
    fileName?: string;
    date?: string;
  };
  const dataUrl = body.imageDataUrl?.trim();
  const fileName = (body.fileName || '').trim();
  const date = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);

  if (!dataUrl || (!dataUrl.startsWith('data:image/') && !dataUrl.startsWith('data:application/pdf'))) {
    return NextResponse.json({ error: 'Please upload a PNG, JPG, WEBP image or a PDF receipt.' }, { status: 400 });
  }

  const db = getD1();
  await ensureSchema(db);
  const now = Date.now();

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (!geminiKey && !openaiKey) {
    return NextResponse.json({
      ok: false,
      reply:
        'No API key loaded in Next.js yet. Make sure GEMINI_API_KEY is in app/.env.local and restart `npm run dev`.',
    });
  }

  let kind: 'receipt' | 'meal' | 'other' = 'other';
  let merchantOrTitle = '';
  let amount = 0;
  let category = 'Other';
  let calories = 500;
  let proteinGrams = 30;
  let parsedOk = false;

  const promptText =
    'Inspect this image carefully. Determine if it clearly shows a financial/shopping/hotel/dining "receipt" (or invoice/bill), an actual "meal" (food/drink), or "other" (such as a selfie, person, pet, scenery, or unrelated object). Return strictly JSON: {"kind": "receipt" | "meal" | "other", "title": string, "amount": number, "category": "Food" | "Transport" | "Bills" | "Health" | "Shopping" | "Entertainment" | "Other", "calories": number, "proteinGrams": number}. Only use "receipt" or "meal" when the image genuinely contains a receipt/invoice or food/drink; otherwise set "kind" to "other" and briefly describe what is in the image in "title". For a receipt/hotel bill, set title to the merchant/hotel name and amount to the final TOTAL paid. For a meal, set title to the dish name and estimate calories and proteinGrams.';

  try {
    if (geminiKey) {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json({ error: 'Invalid file encoding.' }, { status: 400 });
      }
      const [, mimeType, base64Data] = match;
      const models = [process.env.NORTHSTAR_VISION_MODEL || 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3-flash-preview'];
      let res;
      for (const model of models) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        res = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: promptText },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      });
        if (res.ok) break;
        console.warn(`[vision-log] ${model} failed (${res.status}):`, await res.clone().text());
      }

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw) as {
            kind?: 'receipt' | 'meal' | 'other';
            title?: string;
            amount?: number;
            category?: string;
            calories?: number;
            proteinGrams?: number;
          };
          if (parsed.kind === 'receipt' || parsed.kind === 'meal' || parsed.kind === 'other') kind = parsed.kind;
          if (parsed.title) merchantOrTitle = parsed.title.trim();
          if (typeof parsed.amount === 'number' && parsed.amount > 0) amount = parsed.amount;
          if (parsed.category) category = parsed.category;
          if (typeof parsed.calories === 'number' && parsed.calories > 0) calories = Math.round(parsed.calories);
          if (typeof parsed.proteinGrams === 'number' && parsed.proteinGrams >= 0) proteinGrams = Math.round(parsed.proteinGrams);
          parsedOk = true;
        }
      } else {
        const errText = await res.text();
        const errReply = `Gemini Vision error (${res.status}): ${errText.slice(0, 200)}`;
        await db.prepare('INSERT INTO coach_messages (id, user_id, role, text, created_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), user.userId, 'coach', errReply, now).run();
        return NextResponse.json({ ok: false, reply: errReply });
      }
    }
  } catch (err) {
    return NextResponse.json({
      ok: false,
      reply: `Vision request failed: ${err instanceof Error ? err.message : 'network error'}`,
    });
  }

  if (!parsedOk) {
    return NextResponse.json({
      ok: false,
      reply: `Could not read details from “${fileName || 'file'}”.`,
    });
  }

  let reply = '';
  let actionType: 'expense_created' | 'health_logged' = 'expense_created';

  if (kind === 'other') {
    const detected = merchantOrTitle ? ` (${merchantOrTitle})` : '';
    const skipReply = `I see a photo${detected}, not a receipt or meal—nothing was logged. Snap or upload a receipt, bill, or meal photo to track it!`;
    await db
      .prepare('INSERT INTO coach_messages (id, user_id, role, text, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), user.userId, 'coach', skipReply, now)
      .run();
    return NextResponse.json({ ok: true, kind: 'other', reply: skipReply });
  }

  if (kind === 'receipt') {
    const note = merchantOrTitle || fileName || 'Scanned receipt';
    const finalCategory = category || detectCategory(note);
    await db
      .prepare('INSERT INTO expenses(id,user_id,amount_cents,category,note,spent_on,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), user.userId, Math.round(amount * 100), finalCategory, note, date, now, now)
      .run();
    actionType = 'expense_created';
    reply = `Scanned receipt: logged $${amount.toFixed(2)} for “${note}” under ${finalCategory}.`;
  } else {
    const title = merchantOrTitle || 'Scanned meal';
    await db
      .prepare('INSERT INTO health_logs(id,user_id,log_date,kind,title,detail,duration_minutes,calories,protein_grams,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), user.userId, date, 'meal', title, 'Logged via Vision AI', null, calories, proteinGrams, now, now)
      .run();
    actionType = 'health_logged';
    reply = `Scanned meal: logged “${title}” (~${calories} kcal, ${proteinGrams}g protein).`;
  }

  await db
    .prepare('INSERT INTO coach_messages (id, user_id, role, text, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), user.userId, 'coach', reply, now)
    .run();

  return NextResponse.json({
    ok: true,
    kind,
    reply,
    action: { type: actionType },
  });
}
