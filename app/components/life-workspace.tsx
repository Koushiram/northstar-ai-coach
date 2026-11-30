'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Pencil,
  PiggyBank,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ChartContainer } from '@/components/ui/chart';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  RadialBar,
  RadialBarChart,
  XAxis,
} from 'recharts';

export type Section = 'Plan' | 'Goals' | 'Money' | 'Wellbeing' | 'Insights';
type Expense = {
  id: string;
  amountCents: number;
  category: string;
  note: string;
  spentOn: string;
};
type Goal = {
  id: string;
  title: string;
  area: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  targetDate?: string;
  status: string;
};
type HealthLog = {
  id: string;
  logDate: string;
  kind: 'workout' | 'meal' | 'water' | 'steps';
  title: string;
  detail: string;
  durationMinutes?: number;
  calories?: number;
  proteinGrams?: number;
};
type Life = {
  account: {
    balanceCents: number;
    currency: string;
    monthlyBudgetCents: number;
  };
  expenses: Expense[];
  goals: Goal[];
  healthLogs: HealthLog[];
  healthTargets: {
    dailyCalories: number;
    dailyProteinGrams: number;
    dailyWaterMl: number;
    dailySteps: number;
    weeklyWorkouts: number;
  };
};
type PlanItem = {
  id: string;
  time: string;
  title: string;
  type: string;
  duration: number;
};

const empty: Life = {
  account: { balanceCents: 0, currency: 'AUD', monthlyBudgetCents: 0 },
  expenses: [],
  goals: [],
  healthLogs: [],
  healthTargets: {
    dailyCalories: 2200,
    dailyProteinGrams: 120,
    dailyWaterMl: 2500,
    dailySteps: 8000,
    weeklyWorkouts: 4,
  },
};

const day = () => new Date().toLocaleDateString('en-CA');

export function LifeWorkspace({
  section,
  signedIn,
  refreshKey = 0,
  onDataChange,
  onOpenCheckin,
  askCoach,
}: {
  section: Section;
  signedIn: boolean;
  refreshKey?: number;
  onDataChange?: () => void;
  onOpenCheckin?: () => void;
  askCoach: (message: string) => void;
}) {
  const [data, setData] = useState<Life>(empty);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [money, setMoney] = useState({ balance: '', monthlyBudget: '' });
  const [expense, setExpense] = useState({
    amount: '',
    category: 'Food',
    note: '',
    date: day(),
  });
  const [goal, setGoal] = useState({
    title: '',
    area: 'Fitness',
    targetValue: '100',
    currentValue: '0',
    unit: '%',
    targetDate: '',
  });
  const [health, setHealth] = useState({
    kind: 'workout' as 'workout' | 'meal',
    title: '',
    detail: '',
    durationMinutes: '45',
    calories: '',
    proteinGrams: '',
    date: day(),
  });
  const [targets, setTargets] = useState(empty.healthTargets);
  const [planDraft, setPlanDraft] = useState({
    time: '09:00',
    title: '',
    type: 'Focus',
    duration: '45',
  });
  const [editing, setEditing] = useState<{
    type: 'expense' | 'goal' | 'health';
    id: string;
  } | null>(null);

  const load = useCallback(async () => {
    if (!signedIn) return;
    const today = day();
    const [r, p] = await Promise.all([
      fetch(`/api/life?month=${today.slice(0, 7)}`, { cache: 'no-store' }),
      fetch(`/api/plan?date=${today}`, { cache: 'no-store' }),
    ]);
    if (r.ok) {
      const next = (await r.json()) as Life;
      setData(next);
      setTargets(next.healthTargets);
    }
    if (p.ok) {
      const next = (await p.json()) as { plan: { items: PlanItem[] } | null };
      setPlan(next.plan?.items ?? []);
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
  }, [load, refreshKey, section]);

  const mutate = async (
    method: string,
    payload?: Record<string, unknown>,
    query = '',
  ) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/life${query}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const result = (await response.json()) as Life & { error?: string };
      if (!response.ok) {
        setError(result.error || 'That change could not be saved.');
      } else {
        setData(result);
        setTargets(result.healthTargets);
        setNotice('Saved successfully.');
        setEditing(null);
        onDataChange?.();
      }
    } catch {
      setError('Network error while saving. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const cancelEdit = () => {
    setEditing(null);
    setExpense({ amount: '', category: 'Food', note: '', date: day() });
    setGoal({
      title: '',
      area: 'Fitness',
      targetValue: '100',
      currentValue: '0',
      unit: '%',
      targetDate: '',
    });
    setHealth({
      kind: 'workout',
      title: '',
      detail: '',
      durationMinutes: '45',
      calories: '',
      proteinGrams: '',
      date: day(),
    });
  };

  const spent = data.expenses.reduce((s, x) => s + x.amountCents, 0);
  const safe = Math.max(0, data.account.balanceCents - spent);
  const budgetPct = data.account.monthlyBudgetCents
    ? Math.min(100, (spent / data.account.monthlyBudgetCents) * 100)
    : 0;
  const safeExpenses = Array.isArray(data?.expenses) ? data.expenses : [];
  const safeHealthLogs = Array.isArray(data?.healthLogs) ? safeHealthLogs : [];
  const safeGoals = Array.isArray(data?.goals) ? safeGoals : [];
  const recentExpenses = safeExpenses.slice(0, 10);

  const todayStr = day();
  const todayMeals = safeHealthLogs.filter(
    (x) => x.kind === 'meal' && x.logDate === todayStr,
  );
  const todayProtein = todayMeals.reduce((s, x) => s + (x.proteinGrams || 0), 0);
  const todayCalories = todayMeals.reduce((s, x) => s + (x.calories || 0), 0);
  const weekWorkouts = safeHealthLogs
    .filter((x) => x.kind === 'workout')
    .slice(0, 7).length;
  const todayWaterMl = safeHealthLogs
    .filter((x) => x.kind === 'water' && x.logDate === todayStr)
    .reduce((s, x) => s + (x.durationMinutes || 0), 0);
  const todaySteps = safeHealthLogs
    .filter((x) => x.kind === 'steps' && x.logDate === todayStr)
    .reduce((s, x) => s + (x.durationMinutes || 0), 0);

  const savePlan = async (items: PlanItem[]) => {
    setBusy(true);
    setError('');
    setNotice('');
    const sorted = [...items].sort((a, b) => a.time.localeCompare(b.time));
    const response = await fetch('/api/plan', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date: day(), items: sorted }),
    });
    if (response.ok) {
      setPlan(sorted);
      setNotice('Plan saved.');
      onDataChange?.();
    } else {
      setError('Plan could not be saved.');
    }
    setBusy(false);
  };

  if (!signedIn) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Sign in to use this module</CardTitle>
          <CardDescription>
            Your records are private and connected to your Northstar account.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <output className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/[0.06] px-4 py-3 text-sm text-foreground">
          <span className="flex items-center gap-2">
            <Check className="size-4 text-primary" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Dismiss notice"
          >
            <X className="size-4" />
          </button>
        </output>
      )}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="opacity-75 hover:opacity-100"
            aria-label="Dismiss error"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <VisualAnalytics
        section={section}
        data={data}
        plan={plan}
        spent={spent}
        safe={safe}
        budgetPct={budgetPct}
        todayProtein={todayProtein}
        todayCalories={todayCalories}
        weekWorkouts={weekWorkouts}
        targets={targets}
      />

      {section === 'Money' && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Metric
              icon={PiggyBank}
              label="Safe to spend"
              value={`$${(safe / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
              note="Available after monthly expenses"
            />
            <Metric
              icon={TrendingUp}
              label="Spent this month"
              value={`$${(spent / 100).toFixed(2)}`}
              note={`${Math.round(budgetPct)}% of monthly budget`}
            />
            <Metric
              icon={Wallet}
              label="Account balance"
              value={`$${(data.account.balanceCents / 100).toLocaleString()}`}
              note={`Monthly limit $${(data.account.monthlyBudgetCents / 100).toLocaleString()}`}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="border-border/70 shadow-xs">
              <CardHeader>
                <CardTitle>Account & budget</CardTitle>
                <CardDescription>
                  Update your current balance and monthly spending ceiling.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate('POST', {
                      type: 'money',
                      balance:
                        money.balance !== ''
                          ? money.balance
                          : data.account.balanceCents / 100,
                      monthlyBudget:
                        money.monthlyBudget !== ''
                          ? money.monthlyBudget
                          : data.account.monthlyBudgetCents / 100,
                    }).then(() => setMoney({ balance: '', monthlyBudget: '' }));
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      type="number"
                      step="0.01"
                      placeholder={`Balance ($${(data.account.balanceCents / 100).toFixed(0)})`}
                      value={money.balance}
                      onChange={(e) =>
                        setMoney({ ...money, balance: e.target.value })
                      }
                    />
                    <Input
                      type="number"
                      step="0.01"
                      placeholder={`Budget ($${(data.account.monthlyBudgetCents / 100).toFixed(0)})`}
                      value={money.monthlyBudget}
                      onChange={(e) =>
                        setMoney({ ...money, monthlyBudget: e.target.value })
                      }
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={
                      busy ||
                      (money.balance === '' && money.monthlyBudget === '')
                    }
                  >
                    Save money setup
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-border/70 shadow-xs">
              <CardHeader>
                <CardTitle>
                  {editing?.type === 'expense'
                    ? 'Edit transaction'
                    : 'Log transaction'}
                </CardTitle>
                <CardDescription>
                  Every entry updates your safe-to-spend balance immediately.
                </CardDescription>
                {editing?.type === 'expense' && (
                  <CardAction>
                    <Button size="sm" variant="ghost" onClick={cancelEdit}>
                      Cancel
                    </Button>
                  </CardAction>
                )}
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate(
                      editing?.type === 'expense' ? 'PATCH' : 'POST',
                      {
                        type: 'expense',
                        id: editing?.id,
                        ...expense,
                      },
                    ).then(() =>
                      setExpense({
                        amount: '',
                        category: 'Food',
                        note: '',
                        date: day(),
                      }),
                    );
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Amount ($)"
                      value={expense.amount}
                      onChange={(e) =>
                        setExpense({ ...expense, amount: e.target.value })
                      }
                    />
                    <Select
                      value={expense.category}
                      onChange={(v) => setExpense({ ...expense, category: v })}
                      options={[
                        'Food',
                        'Transport',
                        'Bills',
                        'Health',
                        'Shopping',
                        'Entertainment',
                        'Other',
                      ]}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                    <Input
                      required
                      placeholder="Merchant or description"
                      value={expense.note}
                      onChange={(e) =>
                        setExpense({ ...expense, note: e.target.value })
                      }
                    />
                    <Input
                      required
                      type="date"
                      value={expense.date}
                      onChange={(e) =>
                        setExpense({ ...expense, date: e.target.value })
                      }
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={busy}>
                    {editing?.type === 'expense'
                      ? 'Update transaction'
                      : 'Add expense'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/70 shadow-xs">
            <CardHeader>
              <CardTitle>Ledger activity</CardTitle>
              <CardDescription>
                Recent transactions across your monthly budget.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentExpenses.map((x) => (
                <div
                  key={x.id}
                  className="group flex items-center gap-3 rounded-xl border border-border/60 bg-background/70 px-3.5 py-2.5 transition-colors hover:border-border hover:bg-muted/30"
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-xs font-semibold text-primary">
                    {x.category.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{x.note}</p>
                    <p className="text-xs text-muted-foreground">
                      {x.category} · {x.spentOn}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">
                    -${(x.amountCents / 100).toFixed(2)}
                  </p>
                  <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Edit ${x.note}`}
                      onClick={() => {
                        setEditing({ type: 'expense', id: x.id });
                        setExpense({
                          amount: String(x.amountCents / 100),
                          category: x.category,
                          note: x.note,
                          date: x.spentOn,
                        });
                      }}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Delete ${x.note}`}
                      onClick={() =>
                        void mutate(
                          'DELETE',
                          undefined,
                          `?type=expense&id=${encodeURIComponent(x.id)}`,
                        )
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
              {!recentExpenses.length && (
                <Empty text="No expenses logged yet. Add one above or tell Northstar “log $18 for lunch”." />
              )}
            </CardContent>
          </Card>
        </>
      )}

      {section === 'Goals' && (
        <>
          <Card className="border-border/70 shadow-xs">
            <CardHeader>
              <CardTitle>
                {editing?.type === 'goal'
                  ? 'Edit milestone goal'
                  : 'Create a measurable goal'}
              </CardTitle>
              <CardDescription>
                Define clear targets, track incremental progress, and close
                milestones.
              </CardDescription>
              {editing?.type === 'goal' && (
                <CardAction>
                  <Button size="sm" variant="ghost" onClick={cancelEdit}>
                    Cancel edit
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 md:grid-cols-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate(editing?.type === 'goal' ? 'PATCH' : 'POST', {
                    type: 'goal',
                    id: editing?.id,
                    ...goal,
                    status: 'active',
                  }).then(() =>
                    setGoal({
                      title: '',
                      area: 'Fitness',
                      targetValue: '100',
                      currentValue: '0',
                      unit: '%',
                      targetDate: '',
                    }),
                  );
                }}
              >
                <Input
                  required
                  className="md:col-span-2"
                  placeholder="Goal outcome (e.g. Run 10km under 50 mins)"
                  value={goal.title}
                  onChange={(e) => setGoal({ ...goal, title: e.target.value })}
                />
                <Select
                  value={goal.area}
                  onChange={(v) => setGoal({ ...goal, area: v })}
                  options={[
                    'Fitness',
                    'Nutrition',
                    'Career',
                    'Finance',
                    'Personal',
                  ]}
                />
                <Input
                  type="date"
                  value={goal.targetDate}
                  onChange={(e) =>
                    setGoal({ ...goal, targetDate: e.target.value })
                  }
                />
                <Input
                  required
                  type="number"
                  placeholder="Current value"
                  value={goal.currentValue}
                  onChange={(e) =>
                    setGoal({ ...goal, currentValue: e.target.value })
                  }
                />
                <Input
                  required
                  type="number"
                  min="1"
                  placeholder="Target value"
                  value={goal.targetValue}
                  onChange={(e) =>
                    setGoal({ ...goal, targetValue: e.target.value })
                  }
                />
                <Input
                  required
                  placeholder="Unit (%, km, $)"
                  value={goal.unit}
                  onChange={(e) => setGoal({ ...goal, unit: e.target.value })}
                />
                <Button type="submit" disabled={busy}>
                  {editing?.type === 'goal' ? 'Update goal' : 'Create goal'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            {safeGoals.map((x) => {
              const pct = Math.min(
                100,
                Math.round(
                  (x.currentValue / Math.max(1, x.targetValue)) * 100,
                ),
              );
              const done = x.status === 'complete' || pct >= 100;
              return (
                <Card
                  key={x.id}
                  className="group border-border/70 shadow-xs transition-all hover:border-primary/30"
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        className="bg-primary/10 text-primary hover:bg-primary/15"
                        variant="secondary"
                      >
                        {x.area}
                      </Badge>
                      <span className="text-sm font-semibold tabular-nums text-primary">
                        {pct}%
                      </span>
                    </div>
                    <CardTitle className="mt-2 text-lg">{x.title}</CardTitle>
                    <CardDescription>
                      {x.currentValue} / {x.targetValue} {x.unit}
                      {x.targetDate ? ` · Target ${x.targetDate}` : ''}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Progress
                      value={pct}
                      className="[&_[data-slot=progress-indicator]]:bg-primary"
                    />
                    <div className="mt-4 flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={done ? 'secondary' : 'default'}
                        disabled={done}
                        onClick={() =>
                          void mutate('PATCH', {
                            type: 'goal',
                            ...x,
                            currentValue: x.targetValue,
                            status: 'complete',
                          })
                        }
                      >
                        <Check className="size-3.5" />
                        {done ? 'Completed' : 'Mark complete'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditing({ type: 'goal', id: x.id });
                          setGoal({
                            title: x.title,
                            area: x.area,
                            targetValue: String(x.targetValue),
                            currentValue: String(x.currentValue),
                            unit: x.unit,
                            targetDate: x.targetDate || '',
                          });
                        }}
                      >
                        <Pencil className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        className="ml-auto text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 hover:text-destructive"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Delete ${x.title}`}
                        onClick={() =>
                          void mutate(
                            'DELETE',
                            undefined,
                            `?type=goal&id=${encodeURIComponent(x.id)}`,
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {section === 'Wellbeing' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              icon={Utensils}
              label="Protein today"
              value={`${todayProtein}g`}
              note={`Target ${targets.dailyProteinGrams}g`}
            />
            <Metric
              icon={Flame}
              label="Calories today"
              value={`${todayCalories}`}
              note={`Target ${targets.dailyCalories} kcal`}
            />
            <Metric
              icon={Dumbbell}
              label="Workouts logged"
              value={`${weekWorkouts}`}
              note={`Weekly goal ${targets.weeklyWorkouts}`}
            />
            <Metric
              icon={Droplets}
              label="Hydration & Steps"
              value={`${(todayWaterMl / 1000).toFixed(2)}L`}
              note={`${todaySteps.toLocaleString()} / ${targets.dailySteps.toLocaleString()} steps`}
            />
          </div>

          <Card className="border-border/70 shadow-xs">
            <CardHeader>
              <CardTitle>Quick hydration & movement</CardTitle>
              <CardDescription>
                One-tap logging for water intake and daily step milestones.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border/80 hover:border-primary/40 hover:bg-primary/[0.05]"
                disabled={busy}
                onClick={() =>
                  void mutate('POST', {
                    type: 'health',
                    kind: 'water',
                    title: 'Water 250ml',
                    durationMinutes: 250,
                    date: day(),
                  })
                }
              >
                <Droplets className="size-4 text-primary" /> +250 ml water
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border/80 hover:border-primary/40 hover:bg-primary/[0.05]"
                disabled={busy}
                onClick={() =>
                  void mutate('POST', {
                    type: 'health',
                    kind: 'water',
                    title: 'Water 500ml',
                    durationMinutes: 500,
                    date: day(),
                  })
                }
              >
                <Droplets className="size-4 text-primary" /> +500 ml water
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border/80 hover:border-primary/40 hover:bg-primary/[0.05]"
                disabled={busy}
                onClick={() =>
                  void mutate('POST', {
                    type: 'health',
                    kind: 'steps',
                    title: 'Walk 1,000 steps',
                    durationMinutes: 1000,
                    date: day(),
                  })
                }
              >
                <Footprints className="size-4 text-primary" /> +1,000 steps
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-border/80 hover:border-primary/40 hover:bg-primary/[0.05]"
                disabled={busy}
                onClick={() =>
                  void mutate('POST', {
                    type: 'health',
                    kind: 'steps',
                    title: 'Walk 2,500 steps',
                    durationMinutes: 2500,
                    date: day(),
                  })
                }
              >
                <Footprints className="size-4 text-primary" /> +2,500 steps
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border/70 shadow-xs">
            <CardHeader>
              <CardTitle>Daily & weekly baselines</CardTitle>
              <CardDescription>
                Calibrate the nutrition and movement benchmarks Northstar
                coaches toward.
              </CardDescription>
              {onOpenCheckin && (
                <CardAction>
                  <Button variant="outline" size="sm" onClick={onOpenCheckin}>
                    Log morning check-in
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 sm:grid-cols-2 md:grid-cols-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate('POST', { type: 'health_targets', ...targets });
                }}
              >
                {(
                  [
                    ['dailyCalories', 'Calories'],
                    ['dailyProteinGrams', 'Protein (g)'],
                    ['dailyWaterMl', 'Water (ml)'],
                    ['dailySteps', 'Daily steps'],
                    ['weeklyWorkouts', 'Workouts / wk'],
                  ] as const
                ).map(([k, l]) => (
                  <label
                    key={k}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    {l}
                    <NumberPicker
                      value={targets[k]}
                      onChange={(value) =>
                        setTargets({ ...targets, [k]: value })
                      }
                      options={targetOptions(k)}
                      suffix=""
                    />
                  </label>
                ))}
                <Button className="sm:col-span-2 md:col-span-5" type="submit" disabled={busy}>
                  Save baselines
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-border/70 shadow-xs">
            <CardHeader>
              <CardTitle>
                {editing?.type === 'health'
                  ? 'Edit journal entry'
                  : 'Training & nutrition log'}
              </CardTitle>
              <CardDescription>
                Record workouts, meals, macros, and session notes.
              </CardDescription>
              {editing?.type === 'health' && (
                <CardAction>
                  <Button size="sm" variant="ghost" onClick={cancelEdit}>
                    Cancel edit
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 md:grid-cols-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate(editing?.type === 'health' ? 'PATCH' : 'POST', {
                    type: 'health',
                    id: editing?.id,
                    ...health,
                  }).then(() =>
                    setHealth({
                      kind: 'workout',
                      title: '',
                      detail: '',
                      durationMinutes: '45',
                      calories: '',
                      proteinGrams: '',
                      date: day(),
                    }),
                  );
                }}
              >
                <Select
                  value={health.kind}
                  onChange={(v) =>
                    setHealth({ ...health, kind: v as 'workout' | 'meal' })
                  }
                  options={['workout', 'meal']}
                />
                <Input
                  required
                  placeholder={
                    health.kind === 'meal' ? 'Meal name' : 'Workout session'
                  }
                  value={health.title}
                  onChange={(e) =>
                    setHealth({ ...health, title: e.target.value })
                  }
                />
                <Input
                  type="date"
                  value={health.date}
                  onChange={(e) =>
                    setHealth({ ...health, date: e.target.value })
                  }
                />
                {health.kind === 'workout' ? (
                  <Input
                    type="number"
                    placeholder="Duration (min)"
                    value={health.durationMinutes}
                    onChange={(e) =>
                      setHealth({ ...health, durationMinutes: e.target.value })
                    }
                  />
                ) : (
                  <Input
                    type="number"
                    placeholder="Calories (kcal)"
                    value={health.calories}
                    onChange={(e) =>
                      setHealth({ ...health, calories: e.target.value })
                    }
                  />
                )}
                {health.kind === 'meal' && (
                  <Input
                    type="number"
                    placeholder="Protein (g)"
                    value={health.proteinGrams}
                    onChange={(e) =>
                      setHealth({ ...health, proteinGrams: e.target.value })
                    }
                  />
                )}
                <Textarea
                  className={
                    health.kind === 'meal' ? 'md:col-span-3' : 'md:col-span-4'
                  }
                  placeholder="Exercises, sets, ingredients or recovery notes"
                  value={health.detail}
                  onChange={(e) =>
                    setHealth({ ...health, detail: e.target.value })
                  }
                />
                <Button className="md:col-span-4" type="submit" disabled={busy}>
                  {editing?.type === 'health' ? 'Update' : 'Log'} {health.kind}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {(['workout', 'meal'] as const).map((kind) => (
              <Card key={kind} className="border-border/70 shadow-xs">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-primary">
                        {kind === 'workout' ? 'Training' : 'Nutrition'}
                      </p>
                      <CardTitle className="mt-1">
                        {kind === 'workout' ? 'Workout history' : 'Meal journal'}
                      </CardTitle>
                    </div>
                    <Badge
                      variant="secondary"
                      className="bg-primary/10 text-primary"
                    >
                      {safeHealthLogs.filter((x) => x.kind === kind).length}{' '}
                      entries
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {safeHealthLogs
                    .filter((x) => x.kind === kind)
                    .slice(0, 6)
                    .map((x) => (
                      <HealthRecord
                        key={x.id}
                        item={x}
                        onEdit={() => {
                          setEditing({ type: 'health', id: x.id });
                          setHealth({
                            kind: x.kind,
                            title: x.title,
                            detail: x.detail || '',
                            durationMinutes: String(x.durationMinutes || ''),
                            calories: String(x.calories || ''),
                            proteinGrams: String(x.proteinGrams || ''),
                            date: x.logDate,
                          });
                        }}
                        onDelete={() =>
                          void mutate(
                            'DELETE',
                            undefined,
                            `?type=health&id=${encodeURIComponent(x.id)}`,
                          )
                        }
                      />
                    ))}
                  {!safeHealthLogs.some((x) => x.kind === kind) && (
                    <Empty
                      text={
                        kind === 'workout'
                          ? 'No workouts logged yet.'
                          : 'No meals logged yet.'
                      }
                    />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {section === 'Plan' && (
        <Card className="border-border/70 shadow-xs">
          <CardHeader>
            <CardTitle>Daily schedule architect</CardTitle>
            <CardDescription>
              Structure focused work blocks, recovery breaks, and flexible
              buffers.
            </CardDescription>
            <CardAction>
              <Button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const r = await fetch('/api/plan', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ date: day() }),
                  });
                  if (r.ok) {
                    const d = (await r.json()) as {
                      plan: { items: PlanItem[] };
                    };
                    setPlan(d.plan.items);
                    setNotice('Plan generated from your open tasks.');
                    onDataChange?.();
                  }
                  setBusy(false);
                }}
              >
                <Sparkles className="size-4" />
                Auto-build from tasks
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 rounded-2xl border border-border/60 bg-muted/35 p-3 md:grid-cols-5"
              onSubmit={(e) => {
                e.preventDefault();
                const item = {
                  id: crypto.randomUUID(),
                  time: planDraft.time,
                  title: planDraft.title,
                  type: planDraft.type,
                  duration: Number(planDraft.duration) || 45,
                };
                void savePlan([...plan, item]);
                setPlanDraft({ ...planDraft, title: '' });
              }}
            >
              <Input
                type="time"
                value={planDraft.time}
                onChange={(e) =>
                  setPlanDraft({ ...planDraft, time: e.target.value })
                }
              />
              <Input
                required
                className="md:col-span-2"
                placeholder="Focus block title"
                value={planDraft.title}
                onChange={(e) =>
                  setPlanDraft({ ...planDraft, title: e.target.value })
                }
              />
              <Input
                type="number"
                min="5"
                placeholder="Minutes"
                value={planDraft.duration}
                onChange={(e) =>
                  setPlanDraft({ ...planDraft, duration: e.target.value })
                }
              />
              <Button type="submit" disabled={busy}>
                <Plus className="size-4" />
                Add block
              </Button>
            </form>

            <div className="mt-6 space-y-2.5">
              {plan.map((x, i) => (
                <div
                  key={x.id}
                  className="group flex flex-wrap items-center gap-2.5 rounded-2xl border border-border/70 bg-card p-3 transition-all hover:border-primary/30 sm:flex-nowrap"
                >
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full bg-primary" />
                    <Input
                      className="w-28 font-medium tabular-nums"
                      type="time"
                      value={x.time}
                      onChange={(e) => {
                        const next = plan.map((p, n) =>
                          n === i ? { ...p, time: e.target.value } : p,
                        );
                        setPlan(next);
                      }}
                    />
                  </div>
                  <Input
                    className="min-w-0 flex-1 font-medium"
                    value={x.title}
                    onChange={(e) =>
                      setPlan(
                        plan.map((p, n) =>
                          n === i ? { ...p, title: e.target.value } : p,
                        ),
                      )
                    }
                  />
                  <div className="flex items-center gap-1.5">
                    <Input
                      className="w-20 text-center tabular-nums"
                      type="number"
                      value={x.duration}
                      onChange={(e) =>
                        setPlan(
                          plan.map((p, n) =>
                            n === i
                              ? { ...p, duration: Number(e.target.value) }
                              : p,
                          ),
                        )
                      }
                    />
                    <span className="text-xs text-muted-foreground">min</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void savePlan(plan)}
                  >
                    Save
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 hover:text-destructive"
                    aria-label={`Delete ${x.title}`}
                    onClick={() => void savePlan(plan.filter((_, n) => n !== i))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
              {!plan.length && (
                <Empty text="No blocks scheduled yet. Click “Auto-build from tasks” or add a block above." />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {section === 'Insights' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              icon={Target}
              label="Active goals"
              value={String(
                safeGoals.filter((x) => x.status === 'active').length,
              )}
              note="Tracked outcomes"
            />
            <Metric
              icon={Wallet}
              label="Monthly spending"
              value={`$${(spent / 100).toFixed(0)}`}
              note={`${Math.round(budgetPct)}% of budget`}
            />
            <Metric
              icon={Activity}
              label="Protein target"
              value={`${Math.round((todayProtein / Math.max(1, targets.dailyProteinGrams)) * 100)}%`}
              note={`${todayProtein} / ${targets.dailyProteinGrams}g`}
            />
            <Metric
              icon={Calendar}
              label="Scheduled blocks"
              value={String(plan.length)}
              note="Planned for today"
            />
          </div>

          <Card className="overflow-hidden border-0 bg-[#11442B] text-white shadow-[0_24px_70px_-32px_rgba(17,68,43,.8)]">
            <CardHeader>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-white/70">
                <span className="grid size-6 place-items-center rounded-full bg-white/10">
                  <Sparkles className="size-3.5" />
                </span>
                EXECUTIVE INTELLIGENCE
              </div>
              <CardTitle className="text-2xl font-medium">
                Synthesize your priorities, finances, and recovery
              </CardTitle>
              <CardDescription className="max-w-2xl text-white/70">
                Northstar cross-checks your live tasks, spending ledger,
                nutrition logs, and active goals to surface high-leverage
                recommendations.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button
                className="bg-white text-[#11442B] hover:bg-white/90"
                onClick={() =>
                  askCoach(
                    'Give me a professional daily briefing across my tasks, money, goals, fitness and nutrition.',
                  )
                }
              >
                Generate daily briefing <ArrowUpRight className="size-4" />
              </Button>
              <Button
                className="border-white/20 bg-white/10 text-white hover:bg-white/15"
                onClick={() =>
                  askCoach(
                    'What are the three most important improvements I should make this week?',
                  )
                }
              >
                Weekly recommendations
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function VisualAnalytics({
  section,
  data,
  plan,
  spent,
  safe,
  budgetPct,
  todayProtein,
  todayCalories,
  weekWorkouts,
  targets,
}: {
  section: Section;
  data: Life;
  plan: PlanItem[];
  spent: number;
  safe: number;
  budgetPct: number;
  todayProtein: number;
  todayCalories: number;
  weekWorkouts: number;
  targets: Life['healthTargets'];
}) {
  const category = useMemo(() => {
    const totals = new Map<string, number>();
    data.expenses.forEach((x) =>
      totals.set(
        x.category,
        (totals.get(x.category) || 0) + x.amountCents / 100,
      ),
    );
    return [...totals]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [data.expenses]);
  const goalData = safeGoals.slice(0, 6).map((x) => ({
    name: x.title.length > 18 ? `${x.title.slice(0, 18)}…` : x.title,
    progress: Math.min(
      100,
      Math.round((x.currentValue / Math.max(1, x.targetValue)) * 100),
    ),
  }));
  const healthRings = [
    {
      name: 'Protein',
      value: Math.min(
        100,
        Math.round(
          (todayProtein / Math.max(1, targets.dailyProteinGrams)) * 100,
        ),
      ),
      fill: '#11442B',
    },
    {
      name: 'Calories',
      value: Math.min(
        100,
        Math.round((todayCalories / Math.max(1, targets.dailyCalories)) * 100),
      ),
      fill: '#2E7D5B',
    },
    {
      name: 'Workouts',
      value: Math.min(
        100,
        Math.round((weekWorkouts / Math.max(1, targets.weeklyWorkouts)) * 100),
      ),
      fill: '#6BB892',
    },
  ];
  if (section === 'Money')
    return (
      <Card className="overflow-hidden border-border/70 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-xs">
        <CardHeader>
          <CardTitle>Cashflow & budget allocation</CardTitle>
          <CardDescription>
            Live proportion of monthly budget used versus category breakdown.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid items-center gap-6 md:grid-cols-2">
          <div className="relative">
            <ChartContainer
              className="mx-auto h-52 max-w-68"
              config={{
                spent: { label: 'Spent', color: '#11442B' },
                available: { label: 'Available', color: '#DCEBE3' },
              }}
            >
              <PieChart>
                <Pie
                  data={[
                    { name: 'Spent', value: spent || 1 },
                    { name: 'Available', value: safe },
                  ]}
                  dataKey="value"
                  innerRadius={62}
                  outerRadius={86}
                  paddingAngle={3}
                >
                  {['#11442B', '#DCEBE3'].map((color) => (
                    <Cell key={color} fill={color} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <p className="text-3xl font-semibold tracking-tight">
                  {Math.round(budgetPct)}%
                </p>
                <p className="text-xs text-muted-foreground">budget used</p>
              </div>
            </div>
          </div>
          <ChartContainer
            className="h-52"
            config={{ value: { label: 'Spent', color: '#1E6B50' } }}
          >
            <BarChart
              data={category}
              margin={{ left: 0, right: 8, top: 8, bottom: 16 }}
            >
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <Bar dataKey="value" fill="#1E6B50" radius={[8, 8, 2, 2]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    );
  if (section === 'Goals')
    return (
      <Card className="overflow-hidden border-0 bg-[#11442B] text-white shadow-[0_24px_70px_-32px_rgba(17,68,43,.85)]">
        <CardHeader>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-white/70">
            <Target className="size-3.5" />
            OUTCOME HORIZON
          </div>
          <CardTitle className="text-2xl font-medium">
            Active goal momentum
          </CardTitle>
          <CardDescription className="text-white/70">
            Completion velocity across your tracked personal and career
            milestones.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {goalData.map((goalItem, index) => (
            <div
              key={goalItem.name}
              className="rounded-2xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-xs"
            >
              <div
                className="mx-auto grid size-26 place-items-center rounded-full p-2"
                style={{
                  background: `conic-gradient(${['#79DCA8', '#A7F3D0', '#6EE7B7', '#D1FAE5'][index % 4]} ${goalItem.progress}%,rgba(255,255,255,.12) 0)`,
                }}
              >
                <div className="grid size-full place-items-center rounded-full bg-[#11442B]">
                  <span className="text-xl font-semibold tabular-nums">
                    {goalItem.progress}%
                  </span>
                </div>
              </div>
              <p className="mt-3.5 truncate text-center text-sm font-medium">
                {goalItem.name}
              </p>
              <p className="mt-0.5 text-center text-xs text-white/60">
                {goalItem.progress >= 100 ? 'Completed' : 'In progress'}
              </p>
            </div>
          ))}
          {!goalData.length && (
            <p className="col-span-full py-8 text-center text-sm text-white/70">
              Create your first measurable goal below to begin tracking
              momentum.
            </p>
          )}
        </CardContent>
      </Card>
    );
  if (section === 'Plan')
    return (
      <Card className="border-border/70 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-xs">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Time allocation</CardTitle>
              <CardDescription>
                Minutes scheduled across today’s time blocks.
              </CardDescription>
            </div>
            <Badge variant="secondary" className="bg-primary/10 text-primary">
              <Clock className="mr-1 size-3" />
              {plan.reduce((s, x) => s + (x.duration || 0), 0)} min total
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <ChartContainer
            className="h-48"
            config={{ duration: { label: 'Minutes', color: '#1E6B50' } }}
          >
            <BarChart
              data={plan.map((x) => ({ name: x.time, duration: x.duration }))}
            >
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <Bar dataKey="duration" fill="#1E6B50" radius={[8, 8, 2, 2]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    );
  if (section === 'Wellbeing' || section === 'Insights')
    return (
      <Card className="border-border/70 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-xs">
        <CardHeader>
          <CardTitle>
            {section === 'Insights'
              ? 'Performance & recovery balance'
              : 'Daily fulfilment rings'}
          </CardTitle>
          <CardDescription>
            Protein, calorie, and weekly training progress against your
            baselines.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {healthRings.map((item) => (
            <div
              key={item.name}
              className="relative rounded-2xl border border-border/50 bg-background/60 py-2"
            >
              <ChartContainer
                className="mx-auto h-36 max-w-40"
                config={{ value: { label: item.name, color: item.fill } }}
              >
                <RadialBarChart
                  innerRadius="72%"
                  outerRadius="100%"
                  data={[item]}
                  startAngle={90}
                  endAngle={-270}
                >
                  <RadialBar
                    dataKey="value"
                    background
                    cornerRadius={12}
                    fill={item.fill}
                  />
                </RadialBarChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-2xl font-semibold tracking-tight">
                    {item.value}%
                  </p>
                  <p className="text-xs text-muted-foreground">{item.name}</p>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  return null;
}

function Metric({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <Card className="border-border/70 shadow-xs">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardDescription>{label}</CardDescription>
          {Icon && (
            <span className="grid size-8 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon className="size-4" />
            </span>
          )}
        </div>
        <CardTitle className="text-2xl tracking-tight">{value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-xs text-muted-foreground">{note}</p>
      </CardContent>
    </Card>
  );
}

function HealthRecord({
  item,
  onEdit,
  onDelete,
}: {
  item: HealthLog;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="group rounded-2xl border border-border/70 bg-background/80 p-3.5 transition-all hover:border-primary/30 hover:shadow-xs">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          {item.kind === 'workout' ? (
            <Dumbbell className="size-4" />
          ) : (
            <Utensils className="size-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{item.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {item.logDate}
            {item.durationMinutes ? ` · ${item.durationMinutes} min` : ''}
            {item.calories ? ` · ${item.calories} kcal` : ''}
            {item.proteinGrams ? ` · ${item.proteinGrams}g protein` : ''}
          </p>
          {item.detail && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {item.detail}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-3.5" />
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100 hover:text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" />
          Delete
        </Button>
      </div>
    </article>
  );
}

function range(start: number, end: number, step: number) {
  return Array.from(
    { length: Math.floor((end - start) / step) + 1 },
    (_, i) => start + i * step,
  );
}

function targetOptions(key: keyof Life['healthTargets']) {
  if (key === 'dailyProteinGrams') return range(40, 300, 5);
  if (key === 'dailyCalories') return range(1000, 5000, 50);
  if (key === 'dailyWaterMl') return range(500, 6000, 250);
  if (key === 'dailySteps') return range(1000, 30000, 500);
  return range(1, 14, 1);
}

function NumberPicker({
  value,
  onChange,
  options,
  suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  options: number[];
  suffix: string;
}) {
  return (
    <div className="relative mt-1.5 overflow-hidden rounded-xl border border-border/70 bg-gradient-to-b from-muted/50 via-background to-muted/50 shadow-inner">
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full appearance-none bg-transparent px-3 text-center text-sm font-semibold text-foreground outline-none"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option.toLocaleString()} {suffix}
          </option>
        ))}
      </select>
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <select
      className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((x) => (
        <option key={x} value={x}>
          {x[0].toUpperCase() + x.slice(1)}
        </option>
      ))}
    </select>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-xl border border-dashed border-border/70 py-6 text-center text-sm text-muted-foreground">
      {text}
    </p>
  );
}
