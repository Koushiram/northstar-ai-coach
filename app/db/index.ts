const cloudflareEnv: { DB?: D1Database } | undefined = process.env.VERCEL
  ? undefined
  : (await import('cloudflare:workers')).env;

export function getD1(): D1Database {
  if (process.env.VERCEL) {
    throw new Error(
      'Cloudflare D1 binding is unavailable on Vercel. Configure a Vercel-compatible database for production.',
    );
  }
  if (!cloudflareEnv?.DB) {
    throw new Error('Northstar database binding is unavailable.');
  }
  return cloudflareEnv.DB;
}

export async function ensureSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      meta TEXT DEFAULT 'Personal · 30 min' NOT NULL,
      completed INTEGER DEFAULT 0 NOT NULL,
      position INTEGER DEFAULT 0 NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_user_id_id ON tasks (user_id, id)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS wellbeing_checkins (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      checkin_date TEXT NOT NULL,
      sleep_minutes INTEGER,
      energy INTEGER,
      mood INTEGER,
      soreness INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_checkins_user_date ON wellbeing_checkins (user_id, checkin_date)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS daily_plans (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      plan_date TEXT NOT NULL,
      items_json TEXT NOT NULL,
      readiness_score INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_plans_user_date ON daily_plans (user_id, plan_date)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS daily_reviews (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      review_date TEXT NOT NULL,
      win TEXT NOT NULL,
      reflection TEXT NOT NULL,
      evening_energy INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_reviews_user_date ON daily_reviews (user_id, review_date)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS money_accounts (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT DEFAULT 'Main balance' NOT NULL,
      balance_cents INTEGER DEFAULT 0 NOT NULL,
      currency TEXT DEFAULT 'AUD' NOT NULL,
      monthly_budget_cents INTEGER DEFAULT 0 NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_money_accounts_user ON money_accounts (user_id)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      category TEXT DEFAULT 'Other' NOT NULL,
      note TEXT DEFAULT 'Expense' NOT NULL,
      spent_on TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses (user_id, spent_on)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      area TEXT DEFAULT 'Personal' NOT NULL,
      target_value INTEGER DEFAULT 100 NOT NULL,
      current_value INTEGER DEFAULT 0 NOT NULL,
      unit TEXT DEFAULT '%' NOT NULL,
      target_date TEXT,
      status TEXT DEFAULT 'active' NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals (user_id, status)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS health_logs (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      log_date TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT DEFAULT '' NOT NULL,
      duration_minutes INTEGER,
      calories INTEGER,
      protein_grams INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_health_logs_user_date_kind ON health_logs (user_id, log_date, kind)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS health_targets (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      daily_calories INTEGER DEFAULT 2200 NOT NULL,
      daily_protein_grams INTEGER DEFAULT 120 NOT NULL,
      daily_water_ml INTEGER DEFAULT 2500 NOT NULL,
      daily_steps INTEGER DEFAULT 8000 NOT NULL,
      weekly_workouts INTEGER DEFAULT 4 NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_health_targets_user ON health_targets (user_id)'),

    db.prepare(`CREATE TABLE IF NOT EXISTS coach_messages (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_coach_messages_user_time ON coach_messages (user_id, created_at)'),
  ]);
}
