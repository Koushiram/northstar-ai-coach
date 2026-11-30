import { NextResponse } from 'next/server';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { ensureSchema, getD1 } from '@/db';

type Task = { id: string; title: string; meta: string; completed: number; position: number };
type Checkin = { sleepMinutes: number | null; energy: number | null; mood: number | null; soreness: number | null };
type HistoryTurn = { role: 'coach' | 'user'; text: string };

const WELCOME_MSG =
  'I’m ready. Ask what to do next, request a replan, or log tasks, expenses, meals, workouts, and goals.';

function readiness(checkin: Checkin | null) {
  if (!checkin || checkin.sleepMinutes == null || checkin.energy == null || checkin.soreness == null) return 70;
  return Math.round(
    Math.min(checkin.sleepMinutes / 480, 1) * 40 +
      (checkin.energy / 5) * 35 +
      ((6 - checkin.soreness) / 5) * 25,
  );
}

const parseNum = (s: string) => Number(s.replace(/[$,\s]/g, ''));

function cleanTitle(raw: string) {
  const trimmed = raw
    .trim()
    .replace(/^(?:a|an|the)\s+/i, '')
    .replace(/[.!]+$/, '')
    .trim();
  return trimmed ? trimmed[0].toUpperCase() + trimmed.slice(1) : '';
}

function detectCategory(note: string) {
  if (/food|lunch|dinner|breakfast|coffee|snack|grocery|groceries|restaurant|cafe|tea|smoothie|shake|meal/i.test(note)) return 'Food';
  if (/fuel|petrol|uber|ola|taxi|bus|train|metro|flight|transport|parking/i.test(note)) return 'Transport';
  if (/gym|health|doctor|pharmacy|medicine|physio|vitamin/i.test(note)) return 'Health';
  if (/bill|rent|electric|internet|wifi|phone|water|gas/i.test(note)) return 'Bills';
  if (/movie|game|netflix|spotify|concert|entertainment/i.test(note)) return 'Entertainment';
  if (/shop|clothes|amazon|shoes|book/i.test(note)) return 'Shopping';
  return 'Other';
}

async function saveMessage(db: D1Database, userId: string, role: 'user' | 'coach', text: string) {
  await db
    .prepare('INSERT INTO coach_messages (id, user_id, role, text, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, role, text, Date.now())
    .run();
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ messages: [{ role: 'coach', text: WELCOME_MSG }] });
  const db = getD1();
  await ensureSchema(db);
  const rows =
    (
      await db
        .prepare('SELECT role, text FROM coach_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60')
        .bind(user.userId)
        .all<HistoryTurn>()
    ).results ?? [];
  return NextResponse.json({
    messages: rows.length ? rows : [{ role: 'coach', text: WELCOME_MSG }],
  });
}

export async function DELETE() {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const db = getD1();
  await ensureSchema(db);
  await db.prepare('DELETE FROM coach_messages WHERE user_id = ?').bind(user.userId).run();
  return NextResponse.json({
    messages: [{ role: 'coach', text: WELCOME_MSG }],
  });
}

async function executeReplan(
  db: D1Database,
  userId: string,
  date: string,
  savedTasks: Task[],
  lightMode = false,
) {
  const now = Date.now();
  const checkin = await db
    .prepare('SELECT sleep_minutes AS sleepMinutes, energy, mood, soreness FROM wellbeing_checkins WHERE user_id = ? AND checkin_date = ?')
    .bind(userId, date)
    .first<Checkin>();
  const score = readiness(checkin ?? null);
  const isLight = lightMode || score < 60;
  let hour = 9;
  const open = savedTasks.filter((t) => !t.completed);
  const items = open.slice(0, 5).map((t, index) => {
    const duration = isLight ? 35 : index === 0 ? 75 : 45;
    const item = {
      id: t.id,
      time: `${String(hour).padStart(2, '0')}:00`,
      title: t.title,
      type: isLight && index > 0 ? 'Light focus' : index === 0 ? 'Focus' : 'Priority',
      duration,
    };
    hour += Math.ceil(duration / 60) + (isLight ? 1 : index === 0 ? 1 : 0);
    return item;
  });
  if (!items.length) {
    items.push({
      id: 'recovery',
      time: '09:00',
      title: isLight ? 'Light recovery & reflection block' : 'Choose one meaningful priority',
      type: 'Planning',
      duration: 30,
    });
  }
  await db
    .prepare(`INSERT INTO daily_plans (id,user_id,plan_date,items_json,readiness_score,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,plan_date) DO UPDATE SET items_json=excluded.items_json,readiness_score=excluded.readiness_score,updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), userId, date, JSON.stringify(items), score, now, now)
    .run();
  return {
    reply: `${isLight ? 'Adjusted to a lighter schedule' : 'Replanned today'} (${items.length} blocks, readiness ${score}/100): ` +
      items.map((i) => `${i.time} ${i.title} (${i.duration} min)`).join(', '),
    action: { type: 'plan_saved', plan: { items, readinessScore: score } },
  };
}

async function handleSingleClause(
  clause: string,
  db: D1Database,
  userId: string,
  date: string,
  savedTasks: Task[],
): Promise<{ reply: string; action?: Record<string, unknown> } | null> {
  const msg = clause.trim();
  if (!msg) return null;
  const now = Date.now();
  const isQuestion = /\?$/.test(msg) || /^(?:how|what|why|when|show|tell|check|summary|summarize|briefing)\b/i.test(msg);

  // 1. Natural Sleep / Soreness / Energy Check-in
  const sleepNatural = msg.match(/(?:i\s+)?slept\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)?/i)?.[1];
  const sleepKV = msg.match(/sleep\s*[:=]?\s*(\d+(?:\.\d+)?)/i)?.[1];
  const energyKV = msg.match(/energy\s*[:=]?\s*([1-5])/i)?.[1];
  const moodKV = msg.match(/mood\s*[:=]?\s*([1-5])/i)?.[1];
  const sorenessKV = msg.match(/soreness\s*[:=]?\s*([1-5])/i)?.[1];
  const mentionsSore = /\b(?:sore|tired|exhausted|fatigued|low energy)\b/i.test(msg);

  if (sleepNatural || (sleepKV && (energyKV || moodKV || sorenessKV || mentionsSore))) {
    const existing = await db
      .prepare('SELECT sleep_minutes AS sleepMinutes, energy, mood, soreness FROM wellbeing_checkins WHERE user_id = ? AND checkin_date = ?')
      .bind(userId, date)
      .first<Checkin>();
    const sleepHrs = Number(sleepNatural || sleepKV);
    const checkin = {
      checkinDate: date,
      sleepMinutes: Math.round(sleepHrs * 60),
      energy: energyKV ? Number(energyKV) : sleepHrs < 6.5 || mentionsSore ? 2 : (existing?.energy ?? 4),
      mood: moodKV ? Number(moodKV) : (existing?.mood ?? 4),
      soreness: sorenessKV ? Number(sorenessKV) : mentionsSore ? 4 : (existing?.soreness ?? 2),
    };
    await db
      .prepare(`INSERT INTO wellbeing_checkins (id,user_id,checkin_date,sleep_minutes,energy,mood,soreness,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,checkin_date) DO UPDATE SET sleep_minutes=excluded.sleep_minutes,energy=excluded.energy,mood=excluded.mood,soreness=excluded.soreness,updated_at=excluded.updated_at`)
      .bind(crypto.randomUUID(), userId, date, checkin.sleepMinutes, checkin.energy, checkin.mood, checkin.soreness, now, now)
      .run();
    return {
      reply: `Logged check-in (${sleepHrs}h sleep${mentionsSore ? ', sore' : ''}) — readiness is ${readiness(checkin)}/100.`,
      action: { type: 'checkin_saved', checkin },
    };
  }

  // 2. Make schedule/afternoon lighter OR replan day
  if (/(?:make\s+(?:my\s+)?(?:day|today|afternoon|schedule)\s+lighter|lighter\s+(?:afternoon|schedule|day)|(?:generate|create|replan|plan|adjust)\s+(?:my\s+)?(?:day|today|schedule|afternoon))/i.test(msg)) {
    const light = /lighter|recovery|easy|reduce/i.test(msg);
    return executeReplan(db, userId, date, savedTasks, light);
  }

  // 3. Water & Steps quick logging
  const waterMatch = msg.match(/^(?:please\s+)?(?:log|add|drank|drink)\s+(\d+(?:\.\d+)?)\s*(ml|l|liters?|litres?)\s*(?:of\s+)?water[.!]?$/i);
  if (waterMatch) {
    const raw = Number(waterMatch[1]);
    const ml = /l/i.test(waterMatch[2]) && !/ml/i.test(waterMatch[2]) ? Math.round(raw * 1000) : Math.round(raw);
    await db
      .prepare('INSERT INTO health_logs(id,user_id,log_date,kind,title,detail,duration_minutes,calories,protein_grams,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), userId, date, 'water', `Water ${ml}ml`, 'Logged via Northstar coach', ml, null, null, now, now)
      .run();
    return { reply: `Logged ${ml} ml of water.`, action: { type: 'health_logged' } };
  }

  const stepsMatch = msg.match(/^(?:please\s+)?(?:log|add|walked)\s+([\d,]+)\s*steps?[.!]?$/i);
  if (stepsMatch) {
    const steps = parseNum(stepsMatch[1]);
    await db
      .prepare('INSERT INTO health_logs(id,user_id,log_date,kind,title,detail,duration_minutes,calories,protein_grams,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), userId, date, 'steps', `Walk ${steps.toLocaleString()} steps`, 'Logged via Northstar coach', steps, null, null, now, now)
      .run();
    return { reply: `Logged ${steps.toLocaleString()} steps.`, action: { type: 'health_logged' } };
  }

  // 4. Set balance / budget
  const balMatch = msg.match(/^(?:please\s+)?(?:set|update|change)\s+(?:my\s+)?(?:account\s+)?balance\s+(?:to|as)\s*\$?([\d,]+(?:\.\d{1,2})?)[.!]?$/i);
  if (balMatch) {
    const amount = parseNum(balMatch[1]);
    await db
      .prepare(`INSERT INTO money_accounts(id,user_id,name,balance_cents,currency,monthly_budget_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET balance_cents=excluded.balance_cents,updated_at=excluded.updated_at`)
      .bind(crypto.randomUUID(), userId, 'Main balance', Math.round(amount * 100), 'AUD', 0, now, now)
      .run();
    return { reply: `Updated balance to $${amount.toFixed(2)}.`, action: { type: 'money_updated' } };
  }

  const budMatch = msg.match(/^(?:please\s+)?(?:set|update|change)\s+(?:my\s+)?(?:monthly\s+)?budget\s+(?:to|as)\s*\$?([\d,]+(?:\.\d{1,2})?)[.!]?$/i);
  if (budMatch) {
    const amount = parseNum(budMatch[1]);
    await db
      .prepare(`INSERT INTO money_accounts(id,user_id,name,balance_cents,currency,monthly_budget_cents,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET monthly_budget_cents=excluded.monthly_budget_cents,updated_at=excluded.updated_at`)
      .bind(crypto.randomUUID(), userId, 'Main balance', 0, 'AUD', Math.round(amount * 100), now, now)
      .run();
    return { reply: `Updated monthly budget to $${amount.toFixed(2)}.`, action: { type: 'money_updated' } };
  }

  // 5. Log expense
  if (!isQuestion) {
    const looksLikeNonExpense = /(?:task|priority|goal|workout|meal|min|minute|step|water)/i.test(msg) && !/\$|\b(?:spent|spend|paid|bought|expense)\b/i.test(msg);
    const expDirect = !looksLikeNonExpense
      ? msg.match(/^(?:please\s+)?(?:i\s+)?(?:log|add|record|spent|spend|paid|bought)\s+(?:an?\s+)?(?:expense\s+(?:of\s+)?)?\$?([\d,]+(?:\.\d{1,2})?)\s*(?:for|on|at)?\s*(.+)$/i)
      : null;
    const expReverse = !/(?:task|priority|goal|meal|workout|plan)/i.test(msg)
      ? msg.match(/^(?:please\s+)?(?:log|add|record|bought|paid)\s+(.+?)\s+(?:for\s+)?\$?([\d,]+(?:\.\d{1,2})?)[.!]?$/i)
      : null;
    if (expDirect || expReverse) {
      const amount = parseNum(expDirect ? expDirect[1] : expReverse![2]);
      const rawNote = expDirect ? expDirect[2] : expReverse![1];
      const note = cleanTitle(rawNote) || 'Expense';
      if (Number.isFinite(amount) && amount > 0) {
        const category = detectCategory(note);
        await db
          .prepare('INSERT INTO expenses(id,user_id,amount_cents,category,note,spent_on,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
          .bind(crypto.randomUUID(), userId, Math.round(amount * 100), category, note, date, now, now)
          .run();
        return { reply: `Logged $${amount.toFixed(2)} for “${note}” under ${category}.`, action: { type: 'expense_created' } };
      }
    }
  }

  // 6. Add Task (supports "add a 20-min stretch task" or "add task stretch")
  const addTaskMatch = msg.match(/^(?:please\s+)?(?:add|create|remember)\s+(?:a\s+|an\s+)?(?:(\d+)\s*(?:-|\s)?(?:min|minute)s?\s+)?(.+?)(?:\s+task|\s+priority|\s+to\s+my\s+(?:tasks|priorities))?[.!]?$/i);
  if (addTaskMatch && !isQuestion && !/\$/.test(msg) && !/^(?:goal|workout|meal|expense)/i.test(addTaskMatch[2])) {
    const mins = Number(addTaskMatch[1]) || 30;
    const rawTitle = addTaskMatch[2].replace(/^(?:task|priority)\s*[:\-]?\s*/i, '');
    const title = cleanTitle(rawTitle).slice(0, 140);
    if (title) {
      const pos = await db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM tasks WHERE user_id = ?').bind(userId).first<{ next: number }>();
      const meta = `${/stretch|walk|yoga|rest|sleep|gym|run/i.test(title) ? 'Wellbeing' : 'Focus'} · ${mins} min`;
      const task = { id: crypto.randomUUID(), title, meta, completed: 0, position: pos?.next ?? 0 };
      await db
        .prepare('INSERT INTO tasks (id, user_id, title, meta, completed, position, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)')
        .bind(task.id, userId, task.title, task.meta, task.position, now, now)
        .run();
      savedTasks.push(task);
      return { reply: `Added “${title}” (${meta}) to today’s priorities.`, action: { type: 'task_created', task } };
    }
  }

  // 7. Complete / Delete Task
  const doneMatch = msg.match(/^(?:please\s+)?(?:mark\s+(?:task\s+)?|complete\s+(?:task\s+)?|finish\s+(?:task\s+)?)(.+?)(?:\s+as\s+(?:done|complete|completed))?[.!]?$/i);
  if (doneMatch && !/review|day/i.test(doneMatch[1])) {
    const q = doneMatch[1].trim().replace(/^['"“”]|['"“”]$/g, '').toLowerCase();
    const task = savedTasks.find((t) => t.title.toLowerCase().includes(q));
    if (task) {
      await db.prepare('UPDATE tasks SET completed = 1, updated_at = ? WHERE id = ? AND user_id = ?').bind(now, task.id, userId).run();
      return { reply: `Marked “${task.title}” as done.`, action: { type: 'task_completed', task: { ...task, completed: 1 } } };
    }
  }

  const delTaskMatch = msg.match(/^(?:please\s+)?(?:delete|remove)\s+(?:task\s+|priority\s+)?(.+?)[.!]?$/i);
  if (delTaskMatch) {
    const q = delTaskMatch[1].trim().replace(/^['"“”]|['"“”]$/g, '').toLowerCase();
    const task = savedTasks.find((t) => t.title.toLowerCase().includes(q));
    if (task) {
      await db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').bind(task.id, userId).run();
      return { reply: `Deleted task “${task.title}”.`, action: { type: 'task_deleted', task } };
    }
  }

  // 8. Log workout / meal / goal
  const workoutMatch = msg.match(/^(?:please\s+)?(?:log|add|record)\s+(?:a\s+)?(?:(\d+)\s*(?:minute|min)\s+)?(?:workout|gym(?:\s+session)?|run|cardio)\s*(?:for|:|-)?\s*(.*)$/i);
  if (workoutMatch) {
    const durationMinutes = Number(workoutMatch[1]) || 45;
    const title = cleanTitle(workoutMatch[2]) || 'Training session';
    await db
      .prepare('INSERT INTO health_logs(id,user_id,log_date,kind,title,detail,duration_minutes,calories,protein_grams,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), userId, date, 'workout', title, 'Logged via Northstar coach', durationMinutes, null, null, now, now)
      .run();
    return { reply: `Logged ${durationMinutes}-minute workout: “${title}”.`, action: { type: 'health_logged' } };
  }

  const mealMatch = msg.match(/^(?:please\s+)?(?:log|add|record|ate)\s+(?:a\s+)?(?:meal|food|breakfast|lunch|dinner|snack)?\s*[:\-]?\s*(.+)$/i);
  if (mealMatch && /(?:meal|food|breakfast|lunch|dinner|snack|ate|calories|kcal|protein)/i.test(msg) && !/\$/.test(msg)) {
    const detail = mealMatch[1].trim().replace(/[.!]+$/, '');
    const calories = Number(detail.match(/(\d+)\s*(?:kcal|cal|calories)/i)?.[1] || 0) || null;
    const proteinGrams = Number(detail.match(/(\d+)\s*g?\s*protein/i)?.[1] || 0) || null;
    const title = cleanTitle(detail.replace(/\d+\s*(?:kcal|cal|calories|g?\s*protein)/gi, '').replace(/[,·-]+$/g, '')).slice(0, 80) || 'Meal';
    await db
      .prepare('INSERT INTO health_logs(id,user_id,log_date,kind,title,detail,duration_minutes,calories,protein_grams,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), userId, date, 'meal', title, detail, null, calories, proteinGrams, now, now)
      .run();
    return {
      reply: `Logged meal “${title}”${calories ? ` (${calories} kcal` : ''}${proteinGrams ? `, ${proteinGrams}g protein)` : calories ? ')' : ''}.`,
      action: { type: 'health_logged' },
    };
  }

  const goalCreate = msg.match(/^(?:please\s+)?(?:add|create|set)\s+(?:a\s+)?goal\s*(?:to|for)?\s*[:\-]?\s*(.+)$/i);
  if (goalCreate) {
    const title = cleanTitle(goalCreate[1]);
    const area = /gym|fitness|weight|run|strength|workout/i.test(title)
      ? 'Fitness'
      : /protein|diet|calorie|eat|nutrition/i.test(title)
        ? 'Nutrition'
        : /save|money|budget|invest|finance/i.test(title)
          ? 'Finance'
          : /work|career|project|brief|study/i.test(title)
            ? 'Career'
            : 'Personal';
    await db
      .prepare('INSERT INTO goals(id,user_id,title,area,target_value,current_value,unit,target_date,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), userId, title, area, 100, 0, '%', null, 'active', now, now)
      .run();
    return { reply: `Created ${area} goal: “${title}”.`, action: { type: 'goal_created' } };
  }

  return null;
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const body = (await request.json()) as {
    message?: string;
    date?: string;
    history?: HistoryTurn[];
  };
  const message = body.message?.trim();
  const date = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  if (!message || message.length > 1000) {
    return NextResponse.json({ error: 'Enter a message up to 1000 characters.' }, { status: 400 });
  }

  const db = getD1();
  await ensureSchema(db);
  await saveMessage(db, user.userId, 'user', message);

  const month = date.slice(0, 7);
  const [savedTasksRes, checkin, account, expensesRes, goalsRes, healthRes, targets, planRow] = await Promise.all([
    db.prepare('SELECT id, title, meta, completed, position FROM tasks WHERE user_id = ? ORDER BY position, created_at').bind(user.userId).all<Task>(),
    db.prepare('SELECT sleep_minutes AS sleepMinutes, energy, mood, soreness FROM wellbeing_checkins WHERE user_id = ? AND checkin_date = ?').bind(user.userId, date).first<Checkin>(),
    db.prepare('SELECT balance_cents AS balanceCents, monthly_budget_cents AS monthlyBudgetCents FROM money_accounts WHERE user_id = ?').bind(user.userId).first<{ balanceCents: number; monthlyBudgetCents: number }>(),
    db.prepare('SELECT amount_cents AS amountCents, category, note, spent_on AS spentOn FROM expenses WHERE user_id = ? AND spent_on LIKE ? ORDER BY spent_on DESC').bind(user.userId, `${month}%`).all<{ amountCents: number; category: string; note: string; spentOn: string }>(),
    db.prepare('SELECT title, area, current_value AS currentValue, target_value AS targetValue, unit, status FROM goals WHERE user_id = ?').bind(user.userId).all<{ title: string; area: string; currentValue: number; targetValue: number; unit: string; status: string }>(),
    db.prepare('SELECT kind, title, duration_minutes AS durationMinutes, calories, protein_grams AS proteinGrams FROM health_logs WHERE user_id = ? AND log_date = ?').bind(user.userId, date).all<{ kind: string; title: string; durationMinutes: number | null; calories: number | null; proteinGrams: number | null }>(),
    db.prepare('SELECT daily_calories AS dailyCalories, daily_protein_grams AS dailyProteinGrams, daily_water_ml AS dailyWaterMl, daily_steps AS dailySteps, weekly_workouts AS weeklyWorkouts FROM health_targets WHERE user_id = ?').bind(user.userId).first<{ dailyCalories: number; dailyProteinGrams: number; dailyWaterMl: number; dailySteps: number; weeklyWorkouts: number }>(),
    db.prepare('SELECT items_json AS itemsJson FROM daily_plans WHERE user_id = ? AND plan_date = ?').bind(user.userId, date).first<{ itemsJson: string }>(),
  ]);

  const savedTasks = savedTasksRes.results ?? [];

  // Split compound multi-part sentences on semicolons, commas before action verbs, and "and/then"
  const clauses = message
    .split(/\s*;\s*|\s*,\s*(?:and\s+|then\s+)?(?=(?:add|create|log|record|spent|paid|bought|make|replan|plan|adjust|mark|complete|finish|delete|remove|set|update|sleep|slept)\b)|\s+(?:and|then)\s+(?=(?:add|create|log|record|spent|paid|bought|make|replan|plan|adjust|mark|complete|finish|delete|remove|set|update|sleep|slept)\b)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const actionReplies: string[] = [];
  const allActions: Record<string, unknown>[] = [];

  for (const clause of clauses) {
    const res = await handleSingleClause(clause, db, user.userId, date, savedTasks);
    if (res) {
      actionReplies.push(res.reply);
      if (res.action) allActions.push(res.action);
    }
  }

  if (actionReplies.length > 0) {
    const reply = actionReplies.length === 1 ? actionReplies[0] : actionReplies.map((r) => `• ${r}`).join('\n');
    await saveMessage(db, user.userId, 'coach', reply);
    return NextResponse.json({
      reply,
      mode: 'action',
      action: allActions[allActions.length - 1],
      actions: allActions,
    });
  }

  // Advisory responses
  const openTasks = savedTasks.filter((t) => !t.completed);
  const doneCount = savedTasks.length - openTasks.length;
  const score = readiness(checkin ?? null);
  const expenses = expensesRes.results ?? [];
  const monthSpentCents = expenses.reduce((s, e) => s + e.amountCents, 0);
  const balanceCents = account?.balanceCents ?? 0;
  const budgetCents = account?.monthlyBudgetCents ?? 0;
  const safeCents = Math.max(0, balanceCents - monthSpentCents);
  const goals = goalsRes.results ?? [];
  const logs = healthRes.results ?? [];
  const meals = logs.filter((l) => l.kind === 'meal');
  const workouts = logs.filter((l) => l.kind === 'workout');
  const waterMl = logs.filter((l) => l.kind === 'water').reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const steps = logs.filter((l) => l.kind === 'steps').reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const lower = message.toLowerCase();

  let reply = '';
  if (/^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening))[!.\s]*$/i.test(message)) {
    reply = `Ready when you are. You have ${openTasks.length} open priorit${openTasks.length === 1 ? 'y' : 'ies'} and ${score}/100 readiness.\n• Try “What should I focus on right now?”, “Full executive briefing”, or “Log 500ml water and $16 for lunch”.`;
  } else if (/money|budget|spend|spent|balance|expense|safe|cut|save/i.test(lower)) {
    const byCat = new Map<string, number>();
    expenses.forEach((e) => byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amountCents));
    const topCat = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0];
    reply = [
      `Live financial snapshot for ${month}:`,
      `• Safe to spend: $${(safeCents / 100).toFixed(2)}.`,
      `• Spent: $${(monthSpentCents / 100).toFixed(2)}${budgetCents ? ` of $${(budgetCents / 100).toFixed(2)} budget (${Math.round((monthSpentCents / budgetCents) * 100)}%)` : ''}.`,
      topCat ? `• Highest category: ${topCat[0]} ($${(topCat[1] / 100).toFixed(2)}).` : '• No expenses logged yet this month.',
    ].join('\n');
  } else if (/goal|milestone|progress/i.test(lower) && !/task/i.test(lower)) {
    reply = goals.length
      ? [
          `Active goal trajectory (${goals.length} tracked):`,
          ...goals.slice(0, 5).map((g) => `• ${g.title} (${g.area}): ${g.currentValue}/${g.targetValue} ${g.unit}`),
        ].join('\n')
      : 'No active goals yet. Tell me “Create goal run 10km” to start tracking.';
  } else if (/meal|protein|calorie|nutrition|eat|workout|gym|fitness|tired|sleep|energy|recovery|sore|water|hydrat|step/i.test(lower)) {
    const totalCal = meals.reduce((s, m) => s + (m.calories ?? 0), 0);
    const totalPro = meals.reduce((s, m) => s + (m.proteinGrams ?? 0), 0);
    reply = [
      `Readiness is ${score}/100${score < 55 ? ' — prioritize recovery and light movement today.' : ' — strong capacity for focused execution.'}`,
      `• Macros: ${totalPro}g / ${targets?.dailyProteinGrams ?? 120}g protein · ${totalCal} / ${targets?.dailyCalories ?? 2200} kcal.`,
      `• Hydration & Movement: ${(waterMl / 1000).toFixed(2)}L water · ${steps.toLocaleString()} steps · ${workouts.length} workout${workouts.length === 1 ? '' : 's'} today.`,
    ].join('\n');
  } else if (/summary|summarize|briefing|report|how.*(?:day|today|week)|improve/i.test(lower)) {
    const blocks = planRow ? (JSON.parse(planRow.itemsJson) as unknown[]).length : 0;
    reply = [
      `Executive briefing for ${date}:`,
      `• Priorities: ${doneCount}/${savedTasks.length} completed${openTasks[0] ? ` — next up is “${openTasks[0].title}”` : ''}.`,
      `• Readiness & Schedule: ${score}/100 readiness across ${blocks} planned block${blocks === 1 ? '' : 's'}.`,
      `• Finances: $${(safeCents / 100).toFixed(2)} safe to spend ($${(monthSpentCents / 100).toFixed(2)} spent in ${month}).`,
      `• Wellbeing: ${(waterMl / 1000).toFixed(2)}L water, ${steps.toLocaleString()} steps, ${meals.reduce((s, m) => s + (m.proteinGrams ?? 0), 0)}g protein logged today.`,
    ].join('\n');
  } else {
    const next = openTasks[0];
    reply = next
      ? [
          `Your highest-leverage move right now is “${next.title}” (${next.meta}).`,
          `• At ${score}/100 readiness, ${score < 55 ? 'commit to a focused 25-minute sprint, then take a 10-minute recovery break.' : 'lock in a 45–75 minute distraction-free block.'}`,
          `• Need me to act? Try “Replan my day”, “Log 500ml water”, or “Add task prepare investor deck”.`,
        ].join('\n')
      : 'All priorities for today are complete! Log your evening review or tell me a goal or task to line up for tomorrow.';
  }

  await saveMessage(db, user.userId, 'coach', reply);
  return NextResponse.json({ reply, mode: 'guided' });
}
