import { NextResponse } from 'next/server';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { ensureSchema, getD1 } from '@/db';

type Task = { id: string; title: string; meta: string; completed: number };
type Checkin = { sleepMinutes: number | null; energy: number | null; mood: number | null; soreness: number | null };

function calcReadiness(checkin: Checkin | null) {
  if (!checkin || checkin.sleepMinutes == null || checkin.energy == null || checkin.soreness == null) return 75;
  return Math.round(
    Math.min(checkin.sleepMinutes / 480, 1) * 40 +
      (checkin.energy / 5) * 35 +
      ((6 - checkin.soreness) / 5) * 25,
  );
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const body = (await request.json()) as { mode?: 'morning' | 'evening'; date?: string };
  const mode = body.mode === 'evening' ? 'evening' : 'morning';
  const date = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  const month = date.slice(0, 7);

  const db = getD1();
  await ensureSchema(db);

  const [tasksRes, checkin, account, expensesRes, goalsRes, healthRes] = await Promise.all([
    db.prepare('SELECT id, title, meta, completed FROM tasks WHERE user_id = ? ORDER BY position, created_at').bind(user.userId).all<Task>(),
    db.prepare('SELECT sleep_minutes AS sleepMinutes, energy, mood, soreness FROM wellbeing_checkins WHERE user_id = ? AND checkin_date = ?').bind(user.userId, date).first<Checkin>(),
    db.prepare('SELECT balance_cents AS balanceCents, monthly_budget_cents AS monthlyBudgetCents FROM money_accounts WHERE user_id = ?').bind(user.userId).first<{ balanceCents: number; monthlyBudgetCents: number }>(),
    db.prepare('SELECT amount_cents AS amountCents, category, note, spent_on AS spentOn FROM expenses WHERE user_id = ? AND spent_on LIKE ?').bind(user.userId, `${month}%`).all<{ amountCents: number; category: string; note: string; spentOn: string }>(),
    db.prepare('SELECT title, area, current_value AS currentValue, target_value AS targetValue, unit, status FROM goals WHERE user_id = ?').bind(user.userId).all<{ title: string; area: string; currentValue: number; targetValue: number; unit: string; status: string }>(),
    db.prepare('SELECT kind, title, duration_minutes AS durationMinutes, calories, protein_grams AS proteinGrams FROM health_logs WHERE user_id = ? AND log_date = ?').bind(user.userId, date).all<{ kind: string; title: string; durationMinutes: number | null; calories: number | null; proteinGrams: number | null }>(),
  ]);

  const tasks = tasksRes.results ?? [];
  const openTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => Boolean(t.completed));
  const readiness = calcReadiness(checkin ?? null);
  const expenses = expensesRes.results ?? [];
  const monthSpent = expenses.reduce((s, e) => s + e.amountCents, 0);
  const todaySpent = expenses.filter((e) => e.spentOn === date).reduce((s, e) => s + e.amountCents, 0);
  const safeToSpend = Math.max(0, (account?.balanceCents ?? 0) - monthSpent);
  const goals = (goalsRes.results ?? []).filter((g) => g.status === 'active');
  const logs = healthRes.results ?? [];
  const workouts = logs.filter((l) => l.kind === 'workout');
  const meals = logs.filter((l) => l.kind === 'meal');
  const proteinToday = meals.reduce((s, m) => s + (m.proteinGrams ?? 0), 0);

  // Optional LLM enhancement if key is configured
  const apiKey = process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY;
  if (apiKey) {
    const isGemini = !process.env.OPENAI_API_KEY && Boolean(process.env.GEMINI_API_KEY);
    const baseUrl =
      process.env.OPENAI_BASE_URL ||
      (isGemini ? 'https://generativelanguage.googleapis.com/v1beta/openai' : 'https://api.openai.com/v1');
    const model = process.env.NORTHSTAR_COACH_MODEL || (isGemini ? 'gemini-2.5-flash' : 'gpt-4o-mini');

    const prompt =
      mode === 'morning'
        ? `Return strictly JSON: {"headline": string, "bullets": [string, string, string]} for a morning executive briefing. Context: readiness=${readiness}/100, openTasks=${JSON.stringify(openTasks.slice(0, 4).map((t) => t.title))}, safeToSpend=$${(safeToSpend / 100).toFixed(0)}, activeGoals=${JSON.stringify(goals.slice(0, 3).map((g) => g.title))}. Keep each bullet under 110 chars.`
        : `Return strictly JSON: {"win": string, "reflection": string, "suggestedEnergy": number} to pre-fill an evening review. Context: completedTasks=${JSON.stringify(completedTasks.map((t) => t.title))}, openTasks=${JSON.stringify(openTasks.map((t) => t.title))}, workouts=${JSON.stringify(workouts.map((w) => w.title))}, proteinToday=${proteinToday}g, todaySpent=$${(todaySpent / 100).toFixed(2)}.`;

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          temperature: 0.3,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const raw = data.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          return NextResponse.json({ mode, ...parsed });
        }
      }
    } catch {
      // Fall back to deterministic autopilot
    }
  }

  if (mode === 'morning') {
    const headline =
      readiness < 60
        ? `Recovery pacing active (${readiness}/100 readiness) — protect energy with shorter sprints.`
        : `High execution window (${readiness}/100 readiness) — front-load deep work early.`;

    const bullets = [
      openTasks[0]
        ? `Primary focus: Block ${readiness < 60 ? '35' : '75'} mins first thing for “${openTasks[0].title}”.`
        : 'All priorities clear — pick one needle-moving goal milestone for today.',
      `Financial guardrail: $${(safeToSpend / 100).toLocaleString()} safe to spend this month.`,
      goals[0]
        ? `Goal alignment: Advance “${goals[0].title}” (${Math.round((goals[0].currentValue / Math.max(1, goals[0].targetValue)) * 100)}% complete).`
        : 'Wellbeing anchor: Aim for 2.5L water and hit your daily protein target.',
    ];

    return NextResponse.json({ mode: 'morning', headline, bullets });
  }

  // Evening Review pre-fill synthesis
  const winParts: string[] = [];
  if (completedTasks.length > 0) {
    winParts.push(
      `Completed ${completedTasks.length} priorit${completedTasks.length === 1 ? 'y' : 'ies'} including “${completedTasks[0].title}”`,
    );
  }
  if (workouts.length > 0) {
    winParts.push(`logged ${workouts[0].title}`);
  }
  if (proteinToday > 0) {
    winParts.push(`hit ${proteinToday}g protein`);
  }
  const win = winParts.length
    ? `${winParts.join(', ')}.`
    : 'Stayed consistent with daily check-ins and kept priorities organized.';

  const reflection = openTasks[0]
    ? `Start tomorrow with a protected morning block for “${openTasks[0].title}” before checking messages.`
    : todaySpent > 8000
      ? `Keep tomorrow’s discretionary spending lean after spending $${(todaySpent / 100).toFixed(0)} today.`
      : 'Maintain momentum by locking in tomorrow’s top 3 priorities before 9:30 AM.';

  return NextResponse.json({
    mode: 'evening',
    win,
    reflection,
    suggestedEnergy: readiness >= 75 ? 4 : 3,
  });
}
