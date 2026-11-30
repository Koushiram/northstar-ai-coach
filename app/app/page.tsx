'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Flame,
  HeartPulse,
  LayoutDashboard,
  LogIn,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  SunMedium,
  Target,
  Trash2,
  Upload,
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
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LifeWorkspace } from '@/components/life-workspace';

type Priority = {
  id: string;
  title: string;
  meta: string;
  completed: boolean | number;
  position?: number;
};
type Viewer = { userId: string; displayName: string; email: string };
type Checkin = {
  checkinDate: string;
  sleepMinutes: number;
  energy: number;
  mood: number;
  soreness: number;
};
type PlanItem = {
  id: string;
  time: string;
  title: string;
  type: string;
  duration: number;
};
type CoachMessage = { role: 'coach' | 'user'; text: string };
type Section = 'Dashboard' | 'Plan' | 'Goals' | 'Money' | 'Wellbeing' | 'Insights' | 'Profile Settings';

const cleanCoachText = (text: string) => {
  const clean = text
    .replace(/\*+/g, '')
    .replace(/^Recommendation:\s*/i, '')
    .trim();
  if (clean.length < 130 || clean.includes('\n•')) return clean;
  const points = clean
    .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
    ?.map((x) => x.trim())
    .filter(Boolean) ?? [clean];
  return points.length > 1 ? points.map((x) => `• ${x}`).join('\n') : clean;
};

function WheelSelect({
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
    <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-b from-muted/50 via-background to-muted/50 shadow-inner">
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full appearance-none bg-transparent px-3 text-center text-sm font-semibold outline-none"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option} {suffix}
          </option>
        ))}
      </select>
      <div className="pointer-events-none absolute inset-y-2 left-2 right-2 rounded-xl border border-primary/10" />
    </div>
  );
}

type MoneyAccount = {
  balanceCents: number;
  currency: string;
  monthlyBudgetCents: number;
};
type Expense = {
  id: string;
  amountCents: number;
  category: string;
  note: string;
  spentOn: string;
};

const demoPriorities: Priority[] = [
  {
    id: 'demo-1',
    title: 'Finish Northstar product brief',
    meta: 'Deep work · 75 min',
    completed: false,
  },
  {
    id: 'demo-2',
    title: 'Review monthly spending',
    meta: 'Finance · 25 min',
    completed: false,
  },
  {
    id: 'demo-3',
    title: 'Evening strength session',
    meta: 'Health · 45 min',
    completed: false,
  },
];

const timeline = [
  {
    time: '9:30',
    title: 'Northstar product brief',
    type: 'Focus',
    tone: 'focus',
  },
  { time: '11:00', title: 'Team check-in', type: 'Calendar', tone: 'meeting' },
  {
    time: '12:30',
    title: 'Lunch & short walk',
    type: 'Recovery',
    tone: 'rest',
  },
  { time: '2:00', title: 'Open focus block', type: 'Flexible', tone: 'open' },
];

const navItems = [
  ['Dashboard', LayoutDashboard],
  ['Plan', CalendarDays],
  ['Goals', Target],
  ['Money', CircleDollarSign],
  ['Wellbeing', HeartPulse],
  ['Insights', Flame],
] as const;

export default function Home() {
  const [visionUploading, setVisionUploading] = useState(false);
  const visionInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  };

  const openCamera = async () => {
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError("Camera access denied or unavailable. Check browser permissions.");
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1024 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `snapshot-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        stopCamera();
        void handleVisionUpload(file);
      },
      "image/jpeg",
      0.9
    );
  };
  const [activeSection, setActiveSection] = useState<Section>('Dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lifeRefreshKey, setLifeRefreshKey] = useState(0);
  const [priorities, setPriorities] = useState<Priority[]>(demoPriorities);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [profilePrefs, setProfilePrefs] = useState({
    displayName: '',
    email: '',
    location: 'Tiruchirappalli, India',
    tagline: 'Building with clarity & momentum',
    avatarDataUrl: '',
    sleepTarget: 7.5,
    focusTarget: 3,
    dailyBudgetTarget: 1500,
    coachStyle: 'Balanced' as 'Balanced' | 'Direct' | 'Supportive',
    reviewTime: '20:30',
    morningNudge: true,
    eveningReminder: true,
    autoVoiceSend: true,
  });
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('northstar_profile_prefs');
      if (raw) {
        const parsed = JSON.parse(raw);
        setProfilePrefs((prev) => ({ ...prev, ...parsed }));
      }
    } catch {}
  }, []);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setProfilePrefs((p) => {
          const updated = { ...p, avatarDataUrl: dataUrl };
          try {
            window.localStorage.setItem('northstar_profile_prefs', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const saveProfilePrefs = () => {
    try {
      window.localStorage.setItem('northstar_profile_prefs', JSON.stringify(profilePrefs));
      setProfileSavedToast(true);
      setTimeout(() => setProfileSavedToast(false), 2200);
    } catch {}
  };
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const handleLocalAuthSubmit = (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const trimmedEmail = authEmail.trim();
    const trimmedName = authName.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (authMode === 'signup' && !trimmedName) {
      setAuthError('Please enter your name to create an account.');
      return;
    }
    try {
      const storedRaw = window.localStorage.getItem('northstar_accounts');
      const accounts: Record<string, { userId: string; displayName: string; email: string }> =
        storedRaw ? JSON.parse(storedRaw) : {};
      const key = trimmedEmail.toLowerCase();

      let account = accounts[key];
      if (authMode === 'signup') {
        account = {
          userId: account?.userId || 'user_' + crypto.randomUUID().slice(0, 8),
          displayName: trimmedName,
          email: trimmedEmail,
        };
        accounts[key] = account;
      } else if (!account) {
        account = {
          userId: 'user_' + crypto.randomUUID().slice(0, 8),
          displayName: trimmedName || trimmedEmail.split('@')[0],
          email: trimmedEmail,
        };
        accounts[key] = account;
      }

      window.localStorage.setItem('northstar_accounts', JSON.stringify(accounts));
      window.localStorage.setItem('northstar_active_session', JSON.stringify(account));
      setProfilePrefs((prev) => {
        const updated = { ...prev, displayName: account.displayName, email: account.email };
        try { window.localStorage.setItem('northstar_profile_prefs', JSON.stringify(updated)); } catch {}
        return updated;
      });
      setViewer(account);
      setAuthPassword('');
    } catch {
      setAuthError('Could not save account session in browser storage.');
    }
  };

  const handleSignOut = () => {
    try {
      window.localStorage.removeItem('northstar_active_session');
    } catch {}
    setViewer(null);
    setAuthError('');
  };
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [checkin, setCheckin] = useState<Checkin | null>(null);
  const [editingCheckin, setEditingCheckin] = useState(false);
  const [savingCheckin, setSavingCheckin] = useState(false);
  const [checkinDraft, setCheckinDraft] = useState({
    sleepHours: 7.5,
    energy: 4,
    mood: 4,
    soreness: 2,
  });
  const [planItems, setPlanItems] = useState<PlanItem[]>([]);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [proactiveReplanNote, setProactiveReplanNote] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewDraft, setReviewDraft] = useState({
    win: '',
    reflection: '',
    energy: 3,
  });
  const [reviewSaved, setReviewSaved] = useState(false);
  const [morningBriefing, setMorningBriefing] = useState<{ headline: string; bullets: string[] } | null>(null);
  const [autopilotLoading, setAutopilotLoading] = useState(false);
  const [focusActive, setFocusActive] = useState(false);
  const [focusRunning, setFocusRunning] = useState(false);
  const [focusRemaining, setFocusRemaining] = useState(75 * 60);
  const [listening, setListening] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachInput, setCoachInput] = useState('');
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([
    {
      role: 'coach',
      text: 'I’m ready. Ask what to do next, request a replan, or log tasks, expenses, meals, workouts, and goals.',
    },
  ]);
  const [planAdjusted, setPlanAdjusted] = useState(false);
  const voiceReplyRef = useRef(false);
  const voiceRecognitionRef = useRef<{
    stop?: () => void;
    abort?: () => void;
  } | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [account, setAccount] = useState<MoneyAccount>({
    balanceCents: 0,
    currency: 'AUD',
    monthlyBudgetCents: 0,
  });
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [goals, setGoals] = useState<Array<{ id: string; title: string; area: string; currentValue: number; targetValue: number; unit: string; status: string }>>([]);
  const [healthLogs, setHealthLogs] = useState<Array<{ id: string; logDate: string; kind: string; durationMinutes?: number; calories?: number; proteinGrams?: number }>>([]);
  const [healthTargets, setHealthTargets] = useState({ dailyCalories: 2200, dailyProteinGrams: 120, dailyWaterMl: 2500, dailySteps: 8000, weeklyWorkouts: 4 });

  const refreshLife = async () => {
    const localDate = new Date().toLocaleDateString('en-CA');
    const [response, planResponse] = await Promise.all([
      fetch(`/api/life?month=${localDate.slice(0, 7)}`, { cache: 'no-store' }),
      fetch(`/api/plan?date=${localDate}`, { cache: 'no-store' }),
    ]);
    if (response.ok) {
      const data = (await response.json()) as {
        account: MoneyAccount;
        expenses: Expense[];
        goals?: Array<{ id: string; title: string; area: string; currentValue: number; targetValue: number; unit: string; status: string }>;
        healthLogs?: Array<{ id: string; logDate: string; kind: string; durationMinutes?: number; calories?: number; proteinGrams?: number }>;
        healthTargets?: { dailyCalories: number; dailyProteinGrams: number; dailyWaterMl: number; dailySteps: number; weeklyWorkouts: number };
      };
      setAccount(data.account);
      setExpenses(data.expenses);
      if (data.goals) setGoals(data.goals);
      if (data.healthLogs) setHealthLogs(data.healthLogs);
      if (data.healthTargets) setHealthTargets(data.healthTargets);
    }
    if (planResponse.ok) {
      const data = (await planResponse.json()) as {
        plan: { items: PlanItem[] } | null;
      };
      setPlanItems(data.plan?.items ?? []);
    }
  };

  useEffect(() => {
    const load = async () => {
      const meResponse = await fetch('/api/me', { cache: 'no-store' });
      const me = (await meResponse.json()) as { user: Viewer | null };
      let resolvedUser: Viewer | null = me.user;
      if (!resolvedUser) {
        try {
          const activeRaw = window.localStorage.getItem('northstar_active_session');
          if (activeRaw) {
            const parsedSession = JSON.parse(activeRaw) as Viewer;
            if (parsedSession?.userId && parsedSession?.email) {
              resolvedUser = parsedSession;
            }
          }
        } catch {}
      }
      setViewer(resolvedUser);
      setAuthReady(true);
      if (!resolvedUser) return;
      await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seed: true }),
      });
      const taskResponse = await fetch('/api/tasks', { cache: 'no-store' });
      if (taskResponse.ok) {
        const data = (await taskResponse.json()) as { tasks: Priority[] };
        setPriorities(data.tasks);
      }
      const localDate = new Date().toLocaleDateString('en-CA');
      const checkinResponse = await fetch(`/api/checkins?date=${localDate}`, {
        cache: 'no-store',
      });
      if (checkinResponse.ok) {
        const data = (await checkinResponse.json()) as {
          checkin: Checkin | null;
        };
        if (data.checkin) {
          setCheckin(data.checkin);
          setCheckinDraft({
            sleepHours: Math.round((data.checkin.sleepMinutes / 60) * 2) / 2,
            energy: data.checkin.energy,
            mood: data.checkin.mood,
            soreness: data.checkin.soreness,
          });
        } else setEditingCheckin(true);
      }
      const reviewResponse = await fetch(`/api/review?date=${localDate}`, { cache: 'no-store' });
      if (reviewResponse.ok) {
        const rev = (await reviewResponse.json()) as { review: { win: string; reflection: string; energy: number } | null };
        if (rev.review) {
          setReviewDraft(rev.review);
          setReviewSaved(true);
        }
      }
      await refreshLife();
      const chatResponse = await fetch("/api/coach", { cache: "no-store" });
      if (chatResponse.ok) {
        const chatData = (await chatResponse.json()) as { messages?: CoachMessage[] };
        if (chatData.messages?.length) setCoachMessages(chatData.messages);
      }
    };
    void load();
  }, []);

  useEffect(() => {
    if (!focusActive || !focusRunning || focusRemaining <= 0) return;
    const timer = window.setInterval(
      () => setFocusRemaining((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [focusActive, focusRunning, focusRemaining]);

  useEffect(
    () => () => {
      voiceRecognitionRef.current?.abort?.();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    [],
  );

  const togglePriority = async (id: string) => {
    const current = priorities.find((priority) => priority.id === id);
    if (!current) return;
    const completed = !Boolean(current.completed);
    setPriorities((items) =>
      items.map((item) => (item.id === id ? { ...item, completed } : item)),
    );
    if (viewer && !id.startsWith('demo-')) {
      const response = await fetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed }),
      });
      if (!response.ok)
        setPriorities((items) =>
          items.map((item) =>
            item.id === id ? { ...item, completed: !completed } : item,
          ),
        );
    }
  };

  const deletePriority = async (id: string) => {
    const previous = priorities;
    setPriorities((items) => items.filter((item) => item.id !== id));
    if (viewer && !id.startsWith('demo-')) {
      const response = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
      if (!response.ok) setPriorities(previous);
    }
  };

  const addTask = async (event: FormEvent) => {
    event.preventDefault();
    const title = newTaskTitle.trim();
    if (!viewer || !title) return;
    setSavingTask(true);
    const response = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    if (response.ok) {
      const data = (await response.json()) as { task: Priority };
      setPriorities((items) => [...items, data.task]);
      setNewTaskTitle('');
      setAddingTask(false);
    }
    setSavingTask(false);
  };

  const safePriorities = Array.isArray(priorities) ? priorities : [];
  const completedCount = safePriorities.filter((priority) =>
    Boolean(priority.completed),
  ).length;
  const topOpenPriority = safePriorities.find((priority) => !priority.completed);
  const effectiveName = (profilePrefs.displayName || '').trim() || viewer?.displayName || viewer?.email || 'there';
  const firstName = effectiveName.split(/\s|@/)[0] || 'there';
  const initials =
    effectiveName
      .split(/\s|@/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'KN';
  const readinessScore = checkin
    ? Math.round(
        Math.min(checkin.sleepMinutes / 480, 1) * 40 +
          (checkin.energy / 5) * 35 +
          ((6 - checkin.soreness) / 5) * 25,
      )
    : 78;
  const recoveryDay = Boolean(
    checkin &&
    (checkin.energy <= 2 ||
      checkin.sleepMinutes < 360 ||
      checkin.soreness >= 4),
  );
  const [greeting, setGreeting] = useState('Welcome back');
  const [displayDate, setDisplayDate] = useState('');

  useEffect(() => {
    const now = new Date();
    setGreeting(
      now.getHours() < 12
        ? 'Good morning'
        : now.getHours() < 17
          ? 'Good afternoon'
          : 'Good evening',
    );
    setDisplayDate(
      new Intl.DateTimeFormat('en-AU', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(now),
    );
  }, []);

  const runMorningAutopilot = async () => {
    if (!viewer) return;
    setAutopilotLoading(true);
    try {
      const res = await fetch("/api/autopilot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "morning", date: new Date().toLocaleDateString("en-CA") }),
      });
      if (res.ok) {
        const d = (await res.json()) as { headline?: string; bullets?: string[] };
        if (d.headline && d.bullets) setMorningBriefing({ headline: d.headline, bullets: d.bullets });
      }
    } finally {
      setAutopilotLoading(false);
    }
  };

  const openSmartEveningReview = async () => {
    setReviewOpen(true);
    if (!viewer || reviewSaved || reviewDraft.win.trim()) return;
    setAutopilotLoading(true);
    try {
      const res = await fetch("/api/autopilot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "evening", date: new Date().toLocaleDateString("en-CA") }),
      });
      if (res.ok) {
        const d = (await res.json()) as { win?: string; reflection?: string; suggestedEnergy?: number };
        setReviewDraft((prev) => ({
          win: prev.win || d.win || "",
          reflection: prev.reflection || d.reflection || "",
          energy: d.suggestedEnergy || prev.energy,
        }));
      }
    } finally {
      setAutopilotLoading(false);
    }
  };

  const saveCheckin = async (event: FormEvent) => {
    event.preventDefault();
    if (!viewer) return;
    setSavingCheckin(true);
    const nextCheckin: Checkin = {
      checkinDate: new Date().toLocaleDateString('en-CA'),
      sleepMinutes: Math.round(checkinDraft.sleepHours * 60),
      energy: checkinDraft.energy,
      mood: checkinDraft.mood,
      soreness: checkinDraft.soreness,
    };
    const response = await fetch('/api/checkins', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(nextCheckin),
    });
    if (response.ok) {
      setCheckin(nextCheckin);
      setEditingCheckin(false);
      void runMorningAutopilot();
    }
    setSavingCheckin(false);
  };

  const generatePlan = async () => {
    setGeneratingPlan(true);
    try {
      const todayKey = new Date().toLocaleDateString('en-CA');
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const startMinutes = Math.max(8 * 60, Math.ceil((currentMinutes + 15) / 30) * 30);

      const openTasks = priorities
        .filter((task) => !task.completed)
        .slice(0, Math.max(2, Math.min(4, profilePrefs.focusTarget || 3)));

      const isLowReadiness = readinessScore < 60;
      const isHighReadiness = readinessScore >= 80;
      const isEvening = now.getHours() >= 18;

      let cursorMinutes = startMinutes;
      const formatSlot = (mins: number) => {
        const hrs = Math.floor(mins / 60) % 24;
        const rem = mins % 60;
        return `${String(hrs).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
      };

      const parseDuration = (meta: string, index: number) => {
        const match = meta.match(/(\d+)\s*min/i);
        const parsed = match ? Number(match[1]) : index === 0 ? 60 : 35;
        if (isEvening) return Math.min(parsed, 30);
        if (isLowReadiness) return Math.max(20, Math.min(parsed, 40));
        if (isHighReadiness && index === 0) return Math.max(parsed, 60);
        return Math.max(20, Math.min(parsed, 75));
      };

      let proactiveItems: PlanItem[] = [];

      if (openTasks.length > 0) {
        proactiveItems = openTasks.map((task, idx) => {
          const duration = parseDuration(task.meta || '', idx);
          const item: PlanItem = {
            id: task.id || `proactive-${idx}`,
            time: formatSlot(cursorMinutes),
            title: task.title,
            type: idx === 0 && !isLowReadiness ? 'Deep Focus' : isEvening ? 'Wind-Down' : 'Priority',
            duration,
          };
          cursorMinutes += duration + (idx === 0 ? 15 : 10);
          return item;
        });

        if (!isEvening && cursorMinutes < 20 * 60) {
          proactiveItems.push({
            id: 'proactive-reset',
            time: formatSlot(cursorMinutes),
            title: isLowReadiness ? 'Recovery walk & hydration reset' : 'Midday review & buffer',
            type: 'Buffer',
            duration: 20,
          });
        }
      } else {
        proactiveItems = [
          {
            id: 'proactive-anchor',
            time: formatSlot(startMinutes),
            title: isEvening ? 'Evening reflection & tomorrow setup' : 'Set one high-leverage outcome',
            type: isEvening ? 'Review' : 'Focus',
            duration: 25,
          },
        ];
      }

      const stylePrefix =
        profilePrefs.coachStyle === 'Direct'
          ? 'Direct cut:'
          : profilePrefs.coachStyle === 'Supportive'
            ? 'Paced for you:'
            : 'Proactive shift:';

      const note = isEvening
        ? `${stylePrefix} Trimmed evening blocks to ≤30m starting ${proactiveItems[0]?.time} to protect sleep and wind-down.`
        : isLowReadiness
          ? `${stylePrefix} Readiness is ${readinessScore}/100, so blocks from ${proactiveItems[0]?.time} are capped for sustainable momentum with recovery buffer.`
          : `${stylePrefix} Readiness is ${readinessScore}/100—front-loaded "${proactiveItems[0]?.title}" at ${proactiveItems[0]?.time} with buffer spacing.`;

      setPlanItems(proactiveItems);
      setProactiveReplanNote(note);

      if (viewer) {
        const putRes = await fetch('/api/plan', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ date: todayKey, items: proactiveItems }),
        });
        if (!putRes.ok) {
          await fetch('/api/plan', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ date: todayKey }),
          });
        }
        setLifeRefreshKey((k) => k + 1);
      }
    } finally {
      setGeneratingPlan(false);
    }
  };

  const saveReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!viewer) return;
    const response = await fetch('/api/review', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        date: new Date().toLocaleDateString('en-CA'),
        ...reviewDraft,
      }),
    });
    if (response.ok) {
      setReviewSaved(true);
      setReviewOpen(false);
    }
  };

  const handleVisionUpload = async (file: File) => {
    if (!viewer) {
      setCoachOpen(true);
      setCoachMessages((items) => [
        ...items,
        { role: "coach", text: "Sign in first so I can save scanned receipts and meals to your account." },
      ]);
      return;
    }
    setVisionUploading(true);
    setCoachOpen(true);
    setCoachMessages((items) => [
      ...items,
      { role: "user", text: `📷 Uploaded ${file.name}` },
    ]);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Read failed"));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/vision-log", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          fileName: file.name,
          date: new Date().toLocaleDateString("en-CA"),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      setCoachMessages((items) => [
        ...items,
        { role: "coach", text: data.reply || data.error || "Could not analyze image." },
      ]);
      await refreshLife();
      setLifeRefreshKey((k) => k + 1);
    } catch {
      setCoachMessages((items) => [
        ...items,
        { role: "coach", text: "Failed to upload image. Try a smaller photo." },
      ]);
    } finally {
      setVisionUploading(false);
      if (visionInputRef.current) visionInputRef.current.value = "";
    }
  };

  const askCoach = async (event?: FormEvent, suggestedMessage?: string) => {
    event?.preventDefault();
    const message = (suggestedMessage ?? coachInput).trim();
    if (!message || coachBusy) return;
    if (!viewer) {
      setCoachOpen(true);
      return;
    }
    setCoachMessages((items) => [...items, { role: 'user', text: message }]);
    setCoachInput('');
    setCoachBusy(true);
    setCoachOpen(true);
    const response = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message,
        date: new Date().toLocaleDateString('en-CA'),
        history: coachMessages.slice(-8),
      }),
    });
    type CoachAction = {
      type:
        | 'task_created'
        | 'task_completed'
        | 'task_updated'
        | 'task_deleted'
        | 'checkin_saved'
        | 'review_saved'
        | 'plan_saved'
        | 'summary_ready'
        | 'money_updated'
        | 'expense_created'
        | 'goal_created'
        | 'health_logged';
      task?: Priority;
      checkin?: Checkin;
      plan?: { items: PlanItem[]; readinessScore: number };
    };
    const data = (await response.json()) as {
      reply?: string;
      error?: string;
      action?: CoachAction;
      actions?: CoachAction[];
    };
    const allActions = data.actions?.length ? data.actions : data.action ? [data.action] : [];
    let needsLifeRefresh = false;
    for (const act of allActions) {
      if (act.type === 'task_created' && act.task)
        setPriorities((items) => [...items, act.task!]);
      if ((act.type === 'task_completed' || act.type === 'task_updated') && act.task)
        setPriorities((items) => items.map((item) => (item.id === act.task!.id ? act.task! : item)));
      if (act.type === 'task_deleted' && act.task)
        setPriorities((items) => items.filter((item) => item.id !== act.task!.id));
      if (act.type === 'checkin_saved' && act.checkin) {
        setCheckin(act.checkin);
        setEditingCheckin(false);
      }
      if (act.type === 'review_saved') setReviewSaved(true);
      if (act.type === 'plan_saved' && act.plan) {
        setPlanItems(act.plan.items);
        setLifeRefreshKey((k) => k + 1);
      }
      if (['money_updated', 'expense_created', 'goal_created', 'health_logged'].includes(act.type)) {
        needsLifeRefresh = true;
      }
    }
    if (needsLifeRefresh) {
      await refreshLife();
      setLifeRefreshKey((k) => k + 1);
    }
    const reply = cleanCoachText(
      data.reply ?? data.error ?? 'I could not complete that request just now.',
    );
    setCoachMessages((items) => [...items, { role: 'coach', text: reply }]);
    if (voiceReplyRef.current && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        reply.replace(/^•\s*/gm, ''),
      );
      const voices = window.speechSynthesis.getVoices();
      utterance.voice =
        voices.find((voice) =>
          /samantha|victoria|karen|zira|aria|female/i.test(voice.name),
        ) ??
        voices.find((voice) => voice.lang.startsWith('en')) ??
        null;
      utterance.rate = 0.93;
      utterance.pitch = 1.08;
      utterance.volume = 0.9;
      window.speechSynthesis.speak(utterance);
      voiceReplyRef.current = false;
    }
    setCoachBusy(false);
  };

  const startVoice = () => {
    setVoiceError('');
    if (listening && voiceRecognitionRef.current) {
      voiceRecognitionRef.current.stop?.();
      setListening(false);
      return;
    }
    if (typeof window !== 'undefined' && !window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      setVoiceError('Voice recognition requires HTTPS or localhost. On mobile over HTTP, use the keyboard dictation mic or deploy to Cloudflare Workers.');
      setCoachOpen(true);
      return;
    }
    const SpeechRecognition =
      (window as typeof window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition ||
      (window as typeof window & { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice recognition is not supported in this browser. Use Chrome, Edge, or Safari—or tap your keyboard mic.');
      setCoachOpen(true);
      return;
    }
    try {
      voiceRecognitionRef.current?.abort?.();
      const recognition = new SpeechRecognition();
      voiceRecognitionRef.current = recognition;
      recognition.lang = navigator.language || 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;
      recognition.onstart = () => setListening(true);
      recognition.onend = () => setListening(false);
      recognition.onerror = (event: any) => {
        setListening(false);
        const err = event?.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          setVoiceError('Microphone permission blocked. Allow microphone access in your browser/macOS Settings and try again.');
        } else if (err === 'no-speech') {
          setVoiceError('No speech detected. Tap the mic and speak clearly right away.');
        } else if (err === 'network') {
          setVoiceError('Speech service network error (or Brave/Firefox blocks cloud speech). Use Chrome or Safari on localhost/HTTPS.');
        } else {
          setVoiceError(`Voice error (${err || 'unknown'}). Please try again or type your message.`);
        }
        setCoachOpen(true);
      };
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          voiceReplyRef.current = true;
          setCoachOpen(true);
          void askCoach(undefined, transcript);
        }
      };
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone. Check browser permissions and try again.');
      setCoachOpen(true);
    }
  };

  const closeCoach = () => {
    voiceReplyRef.current = false;
    voiceRecognitionRef.current?.abort?.();
    voiceRecognitionRef.current = null;
    setListening(false);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setCoachOpen(false);
  };

  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeGoals = Array.isArray(goals) ? goals : [];
  const safeHealthLogs = Array.isArray(healthLogs) ? healthLogs : [];
  const monthSpent = safeExpenses.reduce((sum, item) => sum + (item?.amountCents ?? 0), 0);
  const budgetUsed = account.monthlyBudgetCents
    ? Math.min(100, Math.round((monthSpent / account.monthlyBudgetCents) * 100))
    : 0;
  const todayKey = new Date().toLocaleDateString('en-CA');
  const todayExpenses = safeExpenses
    .filter((item) => item.spentOn === todayKey)
    .reduce((sum, item) => sum + (item?.amountCents ?? 0), 0);
  const safeToSpend = Math.max(0, account.balanceCents - monthSpent);
  const activeGoals = safeGoals.filter((g) => g.status === "active");
  const todayWaterMl = safeHealthLogs
    .filter((l) => l.kind === "water" && l.logDate === todayKey)
    .reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const todaySteps = safeHealthLogs
    .filter((l) => l.kind === "steps" && l.logDate === todayKey)
    .reduce((s, l) => s + (l.durationMinutes ?? 0), 0);
  const todayProtein = safeHealthLogs
    .filter((l) => l.kind === "meal" && l.logDate === todayKey)
    .reduce((s, l) => s + (l.proteinGrams ?? 0), 0);
  const weekWorkouts = safeHealthLogs.filter((l) => l.kind === "workout").slice(0, 7).length;

if (authReady && !viewer) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
        <Card className="apple-glass-card w-full max-w-md rounded-2xl border p-2">
          <CardHeader className="space-y-2 pb-4">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <Sparkles className="size-4 text-primary" />
              Northstar AI Coach
            </div>
            <CardTitle className="text-2xl font-semibold tracking-tight">
              {authMode === 'signup' ? 'Create your account' : 'Welcome back'}
            </CardTitle>
            <CardDescription>
              {authMode === 'signup'
                ? 'Start fresh with your own personal coaching workspace.'
                : 'Sign in to open your personal workspace.'}
            </CardDescription>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 pt-1">
              <button
                type="button"
                onClick={() => { setAuthMode('signup'); setAuthError(''); }}
                className={`rounded-lg py-1.5 text-sm font-medium transition ${authMode === 'signup' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Create new account
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('signin'); setAuthError(''); }}
                className={`rounded-lg py-1.5 text-sm font-medium transition ${authMode === 'signin' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Sign in
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLocalAuthSubmit} className="space-y-4">
              {authMode === 'signup' && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Full name</label>
                  <Input
                    type="text"
                    placeholder="Enter your name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    required
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Email</label>
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Password</label>
                <Input
                  type="password"
                  placeholder="Enter a password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
              </div>
              {authError && (
                <p className="text-sm text-destructive">{authError}</p>
              )}
              <Button type="submit" className="w-full">
                {authMode === 'signup' ? 'Create new account' : 'Sign in'}
                <ArrowRight className="ml-1.5 size-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1500px]">
        <aside className="hidden">
          <button
            type="button"
            onClick={() => setActiveSection("Dashboard")}
            className="flex items-center gap-3 px-2 text-left"
          >
            <div className="grid size-9 place-items-center rounded-full bg-[#11442B] text-white shadow-sm ring-1 ring-black/5">
              <Sparkles className="size-4" />
            </div>
            <div>
              <p className="font-semibold tracking-tight">Northstar</p>
              <p className="text-xs text-muted-foreground">
                Personal intelligence
              </p>
            </div>
          </button>
          <nav className="mt-10 space-y-1" aria-label="Primary navigation">
            {navItems.map(([label, Icon]) => (
              <button
                key={label}
                onClick={() => setActiveSection(label)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${activeSection === label ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </nav>

        </aside>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-foreground/30 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex w-72 max-w-[82vw] flex-col border-r border-border bg-background px-5 py-6 shadow-2xl">
              <div className="flex items-center justify-between px-2">
                <div className="flex items-center gap-3">
                  <img
                    src="/northstar-logo.png"
                    alt="Northstar app icon"
                    className="size-9 rounded-full object-cover shadow-sm ring-1 ring-black/10"
                  />
                  <div>
                    <p className="font-semibold tracking-tight">Northstar</p>
                    <p className="text-xs text-muted-foreground">
                      Personal intelligence
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                >
                  <X />
                </Button>
              </div>
              <nav className="mt-8 space-y-1" aria-label="Mobile navigation">
                {navItems.map(([label, Icon]) => (
                  <button
                    key={label}
                    onClick={() => {
                      setActiveSection(label);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${activeSection === label ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                  >
                    <Icon className="size-4" />
                    {label}
                  </button>
                ))}
              </nav>

            </div>
          </div>
        )}

        <section className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-8 lg:px-12 lg:pt-8">
          <header className="relative mb-8 overflow-hidden rounded-[28px] border border-white/75 bg-gradient-to-br from-white/75 via-white/55 to-[#d9f3e5]/45 px-4 py-4 shadow-[0_18px_45px_-20px_rgba(17,68,43,0.22),inset_0_1px_1px_rgba(255,255,255,0.95),inset_0_-1px_1px_rgba(255,255,255,0.45)] backdrop-blur-2xl sm:px-6 sm:py-5">
            <div className="pointer-events-none absolute -left-10 -top-12 size-40 rounded-full bg-emerald-200/35 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-14 right-12 size-44 rounded-full bg-teal-100/45 blur-2xl" />
            <div className="relative flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open menu"
                  className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-white/80 bg-white/70 text-foreground shadow-[0_6px_18px_-8px_rgba(17,68,43,0.25),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:bg-white/90 active:scale-95"
                >
                  <Menu className="size-4" />
                </button>
                <img
                  src="/northstar-logo.png"
                  alt="Northstar"
                  className="size-10 shrink-0 rounded-full object-cover shadow-[0_8px_20px_-8px_rgba(17,68,43,0.35)] ring-1 ring-black/10"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span>{displayDate}</span>
                    {profilePrefs.tagline && activeSection === 'Dashboard' && (
                      <>
                        <span className="text-muted-foreground/50">•</span>
                        <span className="truncate rounded-full border border-white/70 bg-white/55 px-2.5 py-0.5 text-[11px] font-medium text-[#1a5f47] backdrop-blur-md">
                          {profilePrefs.tagline}
                        </span>
                      </>
                    )}
                  </div>
                  <h1 className="mt-0.5 truncate text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {activeSection === 'Dashboard'
                      ? `${greeting}, ${firstName}`
                      : activeSection}
                  </h1>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setCoachOpen(true)}
                  aria-label="Open assistant chat"
                  className="grid size-10 cursor-pointer place-items-center rounded-full border border-white/80 bg-white/70 text-foreground shadow-[0_6px_18px_-8px_rgba(17,68,43,0.25),inset_0_1px_0_rgba(255,255,255,0.95)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:bg-white/90 active:scale-95"
                >
                  <MessageCircle className="size-4" />
                </button>
                {authReady && !viewer ? (
                  <button
    type="button"
    onClick={() => { handleSignOut(); setAuthMode('signin'); }}
    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/40 bg-[#11442B]/90 px-4 text-sm font-medium text-white shadow-[0_8px_20px_-8px_rgba(17,68,43,0.5),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-xl transition hover:bg-[#11442B]"
  >
    <LogIn className="size-4" /> Sign in
  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveSection('Profile Settings')}
                    title={profilePrefs.email || viewer?.email || 'Profile settings'}
                    aria-label="Open profile settings"
                    className="grid size-10 cursor-pointer place-items-center overflow-hidden rounded-full border border-white/85 bg-[#d9f3e5]/85 text-sm font-semibold text-[#1a5f47] shadow-[0_8px_20px_-8px_rgba(17,68,43,0.35),inset_0_1px_1px_rgba(255,255,255,0.95)] backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:ring-2 hover:ring-white/80 active:scale-95"
                  >
                    {profilePrefs.avatarDataUrl ? (
                      <img
                        src={profilePrefs.avatarDataUrl}
                        alt={effectiveName}
                        className="size-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </button>
                )}
              </div>
            </div>
          </header>

          {activeSection === 'Dashboard' ? (
            <div className="space-y-6">
              {/* Top Executive Pulse Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setEditingCheckin(true)}
                  className="group rounded-2xl border border-border/60 bg-card/80 p-3.5 text-left shadow-2xs backdrop-blur-xs transition hover:-translate-y-0.5 hover:border-[#11442B]/30 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Readiness</span>
                    <span className="grid size-6 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700">
                      <HeartPulse className="size-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight tabular-nums">
                      {readinessScore}
                    </span>
                    <span className="text-xs text-muted-foreground">/ 100</span>
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-700">
                    {recoveryDay ? 'Light load advised' : 'Prime for deep work'}
                  </p>
                </button>

                <div className="rounded-2xl border border-border/60 bg-card/80 p-3.5 shadow-2xs backdrop-blur-xs">
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Priorities</span>
                    <span className="grid size-6 place-items-center rounded-lg bg-[#11442B]/10 text-[#11442B]">
                      <Check className="size-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight tabular-nums">
                      {completedCount}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      of {safePriorities.length} done
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {topOpenPriority ? `Next: ${topOpenPriority.title}` : 'All cleared today'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSection('Money')}
                  className="group rounded-2xl border border-border/60 bg-card/80 p-3.5 text-left shadow-2xs backdrop-blur-xs transition hover:-translate-y-0.5 hover:border-[#11442B]/30 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Safe to Spend</span>
                    <span className="grid size-6 place-items-center rounded-lg bg-amber-500/10 text-amber-700">
                      <CircleDollarSign className="size-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight tabular-nums">
                      ${(safeToSpend / 100).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    ${(todayExpenses / 100).toFixed(0)} spent today
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('Goals')}
                  className="group rounded-2xl border border-border/60 bg-card/80 p-3.5 text-left shadow-2xs backdrop-blur-xs transition hover:-translate-y-0.5 hover:border-[#11442B]/30 hover:shadow-sm"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>Focus Target</span>
                    <span className="grid size-6 place-items-center rounded-lg bg-sky-500/10 text-sky-700">
                      <Target className="size-3.5" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight tabular-nums">
                      {profilePrefs.focusTarget}
                    </span>
                    <span className="text-xs text-muted-foreground">blocks / day</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {activeGoals.length} active milestone{activeGoals.length === 1 ? '' : 's'}
                  </p>
                </button>
              </div>

              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.78fr)]">
                <div className="space-y-6">
                  {viewer && profilePrefs.morningNudge && (
                    <div className="rounded-2xl border border-[#11442B]/20 bg-gradient-to-r from-[#11442B] via-[#175537] to-[#1D6341] p-4 text-white shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 backdrop-blur-xs">
                            <Sparkles className="size-4" />
                          </span>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/75">
                              Morning Autopilot
                            </p>
                            <p className="text-sm font-medium text-white">
                              {morningBriefing
                                ? morningBriefing.headline
                                : 'Synthesize your daily plan from today’s readiness, budget, and active goals.'}
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          className="bg-white text-[#11442B] shadow-2xs hover:bg-white/90"
                          disabled={autopilotLoading}
                          onClick={() => void runMorningAutopilot()}
                        >
                          {autopilotLoading
                            ? 'Synthesizing…'
                            : morningBriefing
                              ? 'Refresh briefing'
                              : 'Run morning briefing'}
                        </Button>
                      </div>
                      {morningBriefing && (
                        <div className="mt-3.5 grid gap-2.5 border-t border-white/15 pt-3.5 md:grid-cols-3">
                          {morningBriefing.bullets.map((bullet, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl bg-white/10 px-3 py-2.5 text-xs leading-relaxed text-white/95"
                            >
                              {bullet}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Signature Hero Card */}
                  <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[#0E3B25] via-[#154F33] to-[#1E6A46] text-white ring-0 shadow-[0_24px_65px_-28px_rgba(17,68,43,0.65)]">
                    <div className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-emerald-300/10 blur-3xl" />
                    <div className="pointer-events-none absolute -bottom-20 left-1/3 size-56 rounded-full bg-teal-200/10 blur-3xl" />
                    <CardHeader className="relative pb-0">
                      <div className="mb-4 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/90 backdrop-blur-xs">
                        <Sparkles className="size-3.5 text-emerald-200" />
                        Your Next Best Move
                      </div>
                      <CardTitle className="max-w-2xl text-2xl font-semibold leading-snug tracking-tight sm:text-[28px]">
                        {!topOpenPriority
                          ? 'You have cleared all of today’s priorities.'
                          : recoveryDay
                            ? `Reduce today’s load and protect 25 focused minutes for “${topOpenPriority.title}”.`
                            : `Protect the next ${planItems[0]?.duration ?? 75} minutes for “${topOpenPriority.title}”.`}
                      </CardTitle>
                      <CardDescription className="mt-2.5 max-w-xl text-sm leading-relaxed text-white/75">
                        {!topOpenPriority
                          ? 'Take a recovery break, review your progress, or add one meaningful goal for tomorrow.'
                          : recoveryDay
                            ? 'Your check-in shows limited recovery. Keep your main priority light, add buffer, and make intense training optional.'
                            : 'Your energy is strongest now, and your schedule has enough buffer to make real progress.'}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="relative mt-6 flex flex-wrap items-center gap-3">
                      <Button
                        onClick={() => {
                          setFocusRemaining((planItems[0]?.duration ?? 75) * 60);
                          setFocusActive(true);
                          setFocusRunning(true);
                        }}
                        className="h-10 rounded-xl bg-white px-5 font-semibold text-[#11442B] shadow-sm transition hover:bg-emerald-50"
                      >
                        Start focus session <ArrowRight className="ml-1 size-4" />
                      </Button>
                      <Button
                        onClick={async () => {
                          await generatePlan();
                          setPlanAdjusted(true);
                        }}
                        disabled={generatingPlan}
                        className="h-10 rounded-xl border border-white/20 bg-white/10 px-4 text-white backdrop-blur-xs transition hover:bg-white/20"
                      >
                        {generatingPlan ? 'Adjusting…' : 'Adjust my plan'}
                      </Button>
                    </CardContent>
                  </Card>

                  {planAdjusted && (
                    <div
                      className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-950 shadow-2xs"
                      role="status"
                    >
                      <span>
                        Your plan has been regenerated from current priorities and readiness. Open Plan to review or edit every block.
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setPlanAdjusted(false)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  )}

                  <div className="grid items-stretch gap-6 md:grid-cols-2">
                    <Card className="apple-glass-card flex h-full flex-col rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <span className="grid size-7 place-items-center rounded-lg bg-[#d9f3e5] text-[#1a5f47]">
                            <Flame className="size-4" />
                          </span>
                          <div>
                            <CardTitle className="text-base">Today’s priorities</CardTitle>
                            <CardDescription className="text-xs">
                              {completedCount} of {safePriorities.length} complete · {viewer ? 'Synced' : 'Local mode'}
                            </CardDescription>
                          </div>
                        </div>
                        <CardAction>
                          <Button
                            onClick={() => setAddingTask((open) => !open)}
                            variant="outline"
                            size="icon"
                            className="size-8 rounded-lg"
                            aria-label="Add priority"
                          >
                            {addingTask ? <X className="size-4" /> : <Plus className="size-4" />}
                          </Button>
                        </CardAction>
                      </CardHeader>
                      <CardContent className="space-y-2.5">
                        {addingTask && viewer && (
                          <form
                            onSubmit={addTask}
                            className="mb-3 flex gap-2 rounded-xl border bg-muted/40 p-2"
                          >
                            <Input
                              autoFocus
                              value={newTaskTitle}
                              onChange={(event) => setNewTaskTitle(event.target.value)}
                              placeholder="Add a priority…"
                              maxLength={140}
                            />
                            <Button
                              type="submit"
                              disabled={savingTask || !newTaskTitle.trim()}
                            >
                              {savingTask ? 'Saving' : 'Add'}
                            </Button>
                          </form>
                        )}
                        {priorities.map((priority, index) => {
                          const done = Boolean(priority.completed);
                          return (
                            <div
                              key={priority.id}
                              className={`group flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-3 transition-all ${
                                done
                                  ? 'border-transparent bg-muted/40 opacity-70'
                                  : index === 0
                                    ? 'border-[#11442B]/30 bg-[#d9f3e5]/30 shadow-2xs'
                                    : 'border-border/60 bg-card hover:border-border hover:bg-muted/20'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => togglePriority(priority.id)}
                                className="flex min-w-0 flex-1 items-start gap-3 text-left"
                              >
                                <span
                                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors ${
                                    done
                                      ? 'border-[#11442B] bg-[#11442B] text-white'
                                      : index === 0
                                        ? 'border-[#11442B]/60 bg-background'
                                        : 'border-border bg-background'
                                  }`}
                                >
                                  {done && <Check className="size-3" />}
                                </span>
                                <span className="min-w-0">
                                  <span
                                    className={`block text-sm font-medium ${
                                      done ? 'text-muted-foreground line-through' : ''
                                    }`}
                                  >
                                    {priority.title}
                                  </span>
                                  <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                                    {!done && index === 0 && (
                                      <span className="inline-block rounded-md bg-[#11442B]/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#11442B]">
                                        Top focus
                                      </span>
                                    )}
                                    <span>{priority.meta}</span>
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void deletePriority(priority.id)}
                                aria-label={`Delete ${priority.title}`}
                                className="rounded-lg p-1.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:bg-muted"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          );
                        })}
                        {!safePriorities.length && (
                          <p className="py-6 text-center text-sm text-muted-foreground">
                            No priorities yet. Click + above or ask Northstar to add a task.
                          </p>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="apple-glass-card flex h-full flex-col rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <span className="grid size-7 place-items-center rounded-lg bg-sky-500/10 text-sky-700">
                            <Clock3 className="size-4" />
                          </span>
                          <div>
                            <CardTitle className="text-base">Today’s rhythm</CardTitle>
                            <CardDescription className="text-xs">
                              {(Array.isArray(planItems) ? planItems : []).length
                                ? `${planItems.length} scheduled blocks`
                                : 'Time-blocked flow'}
                            </CardDescription>
                          </div>
                        </div>
                        <CardAction>
                          <Button
                            onClick={generatePlan}
                            disabled={!viewer || generatingPlan}
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-lg text-xs"
                          >
                            {generatingPlan
                              ? 'Planning…'
                              : (Array.isArray(planItems) ? planItems : []).length
                                ? 'Replan'
                                : 'Generate'}
                          </Button>
                        </CardAction>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {((Array.isArray(planItems) ? planItems : []).length ? planItems : (Array.isArray(timeline) ? timeline : [])).map((item) => (
                          <div
                            key={`${item.time}-${item.title}`}
                            className="grid grid-cols-[48px_12px_1fr] items-start gap-3"
                          >
                            <span className="pt-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                              {item.time}
                            </span>
                            <div className="flex flex-col items-center pt-1.5">
                              <span
                                className={`size-2.5 rounded-full ring-4 ring-background timeline-${
                                  'tone' in item
                                    ? item.tone
                                    : item.type === 'Focus'
                                      ? 'focus'
                                      : 'open'
                                }`}
                              />
                            </div>
                            <div className="min-w-0 rounded-xl border border-border/50 bg-muted/25 px-3 py-2">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {item.type}
                                {'duration' in item ? ` · ${item.duration} min` : ''}
                              </p>
                            </div>
                          </div>
                        ))}

                        {proactiveReplanNote && (
                          <div className="mt-3 rounded-xl border border-emerald-900/15 bg-[#11442B]/[0.04] p-3 text-xs leading-relaxed text-foreground/90">
                            <div className="flex items-start justify-between gap-2">
                              <p>{proactiveReplanNote}</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setCoachOpen(true);
                                  setCoachInput('Help me fine-tune my replanned schedule for the rest of today.');
                                }}
                                className="shrink-0 font-semibold text-[#11442B] underline-offset-2 hover:underline"
                              >
                                Tune
                              </button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid gap-6 md:grid-cols-2">
                    <Card className="apple-glass-card rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-[#d9f3e5] text-[#1a5f47]">
                          <Target className="size-4" />
                        </span>
                        <div>
                          <CardTitle className="text-base">Goals & milestones</CardTitle>
                          <CardDescription className="text-xs">
                            {activeGoals.length} active outcome{activeGoals.length === 1 ? '' : 's'}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3.5">
                      {activeGoals.slice(0, 3).map((g) => {
                        const pct = Math.min(
                          100,
                          Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100)
                        );
                        return (
                          <div key={g.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="truncate font-medium">{g.title}</span>
                              <span className="ml-2 shrink-0 font-semibold tabular-nums text-[#11442B]">
                                {pct}%
                              </span>
                            </div>
                            <Progress
                              value={pct}
                              className="h-2 [&_[data-slot=progress-indicator]]:bg-[#11442B]"
                            />
                          </div>
                        );
                      })}
                      {!activeGoals.length && (
                        <p className="text-xs text-muted-foreground">
                          No active goals yet. Ask Northstar to create a goal or open Goals in the menu.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                    {profilePrefs.eveningReminder && (
                    <Card className="apple-glass-card flex h-full flex-col rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <span className="grid size-7 place-items-center rounded-lg bg-[#11442B]/10 text-[#11442B]">
                            <Moon className="size-4" />
                          </span>
                          <div>
                            <CardTitle className="text-base">Evening review</CardTitle>
                            <CardDescription className="text-xs">
                              Scheduled for {(() => {
  const [hh, mm] = (profilePrefs.reviewTime || '20:30').split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return '8:30 PM';
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
})()}
                            </CardDescription>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm font-medium">
                          Close the day with intention.
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Capture wins, carry over unfinished tasks, and set up tomorrow.
                        </p>
                        <Button
                          onClick={() => void openSmartEveningReview()}
                          variant="outline"
                          className="mt-4 w-full justify-between rounded-xl"
                        >
                          {reviewSaved ? 'Review saved' : `Start at ${(() => {
  const [hh, mm] = (profilePrefs.reviewTime || '20:30').split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return '8:30 PM';
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
})()}`}{' '}
                          <ChevronRight className="size-4" />
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                  </div>
                </div>

                <div className="space-y-6">
                  <Card className="apple-glass-card rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700">
                          <SunMedium className="size-4" />
                        </span>
                        <div>
                          <CardTitle className="text-base">Daily readiness</CardTitle>
                          <CardDescription className="text-xs">
                            {checkin ? 'Based on today’s check-in' : 'Morning recovery index'}
                          </CardDescription>
                        </div>
                      </div>
                      <CardAction>
                        {viewer ? (
                          <Button
                            onClick={() => setEditingCheckin((open) => !open)}
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-lg text-xs"
                          >
                            {editingCheckin ? 'Close' : checkin ? 'Update' : 'Check in'}
                          </Button>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-800">Demo</Badge>
                        )}
                      </CardAction>
                    </CardHeader>
                    <CardContent>
                      {editingCheckin && viewer ? (
                        <form onSubmit={saveCheckin} className="space-y-3.5">
                          <div className="grid grid-cols-2 gap-3">
                            <label className="block text-xs font-medium text-muted-foreground">
                              Sleep
                              <div className="mt-1.5 text-foreground">
                                <WheelSelect
                                  value={checkinDraft.sleepHours}
                                  onChange={(sleepHours) =>
                                    setCheckinDraft((draft) => ({
                                      ...draft,
                                      sleepHours,
                                    }))
                                  }
                                  options={Array.from({ length: 29 }, (_, index) => index / 2)}
                                  suffix="hrs"
                                />
                              </div>
                            </label>
                            {(
                              [
                                ['Energy', 'energy'],
                                ['Mood', 'mood'],
                                ['Soreness', 'soreness'],
                              ] as const
                            ).map(([label, key]) => (
                              <div key={key}>
                                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                                  {label}
                                </p>
                                <WheelSelect
                                  value={checkinDraft[key]}
                                  onChange={(score) =>
                                    setCheckinDraft((draft) => ({
                                      ...draft,
                                      [key]: score,
                                    }))
                                  }
                                  options={[1, 2, 3, 4, 5]}
                                  suffix="/ 5"
                                />
                              </div>
                            ))}
                          </div>
                          <Button type="submit" className="w-full" disabled={savingCheckin}>
                            {savingCheckin ? 'Saving check-in…' : 'Save morning check-in'}
                          </Button>
                        </form>
                      ) : (
                        <>
                          <div className="mb-4 flex items-baseline justify-between">
                            <div className="flex items-baseline gap-2">
                              <span className="text-4xl font-semibold tracking-tight tabular-nums">
                                {readinessScore}
                              </span>
                              <span className="text-sm text-muted-foreground">/ 100</span>
                            </div>
                            <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                              {readinessScore >= 75 ? 'Optimal' : readinessScore >= 55 ? 'Steady' : 'Recovery'}
                            </span>
                          </div>
                          <Progress
                            value={readinessScore}
                            className="h-2 [&_[data-slot=progress-indicator]]:bg-emerald-600"
                          />
                          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                            {[
                              [
                                'Sleep',
                                checkin
                                  ? `${Math.floor(checkin.sleepMinutes / 60)}h ${checkin.sleepMinutes % 60}m`
                                  : `${profilePrefs.sleepTarget}h goal`,
                              ],
                              ['Energy', checkin ? `${checkin.energy}/5` : 'Good'],
                              ['Load', recoveryDay ? 'Reduce' : 'Light'],
                            ].map(([label, value]) => (
                              <div
                                key={label}
                                className="rounded-xl border border-border/50 bg-muted/40 p-2.5"
                              >
                                <p className="text-[11px] text-muted-foreground">{label}</p>
                                <p className="mt-0.5 text-sm font-semibold">{value}</p>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="apple-glass-card rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-amber-500/10 text-amber-700">
                          <CircleDollarSign className="size-4" />
                        </span>
                        <div>
                          <CardTitle className="text-base">Money pulse</CardTitle>
                          <CardDescription className="text-xs">
                            Private expense & cashflow ledger
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/50 bg-muted/30 p-3">
                        <div>
                          <p className="text-[11px] text-muted-foreground">Balance</p>
                          <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums">
                            ${(account.balanceCents / 100).toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Spent today</p>
                          <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums">
                            ${(todayExpenses / 100).toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <Progress
                        value={budgetUsed}
                        className="mt-4 h-2 [&_[data-slot=progress-indicator]]:bg-[#11442B]"
                      />
                      <p className="mt-2 text-xs text-muted-foreground">
                        ${(monthSpent / 100).toFixed(2)} spent · ${(safeToSpend / 100).toLocaleString()} safe to spend
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="apple-glass-card rounded-3xl transition-colors duration-200 hover:border-black/[0.1]">
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-rose-500/10 text-rose-700">
                          <HeartPulse className="size-4" />
                        </span>
                        <div>
                          <CardTitle className="text-base">Wellbeing & insights</CardTitle>
                          <CardDescription className="text-xs">
                            Nutrition, movement & execution pulse
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5 text-center">
                        <div className="rounded-xl border border-border/50 bg-muted/40 p-2.5">
                          <p className="text-[11px] text-muted-foreground">Protein</p>
                          <p className="mt-0.5 text-sm font-semibold tabular-nums">
                            {todayProtein}g{' '}
                            <span className="font-normal text-muted-foreground">
                              / {healthTargets.dailyProteinGrams}g
                            </span>
                          </p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-muted/40 p-2.5">
                          <p className="text-[11px] text-muted-foreground">Hydration</p>
                          <p className="mt-0.5 text-sm font-semibold tabular-nums">
                            {(todayWaterMl / 1000).toFixed(2)}L{' '}
                            <span className="font-normal text-muted-foreground">
                              / {(healthTargets.dailyWaterMl / 1000).toFixed(1)}L
                            </span>
                          </p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-muted/40 p-2.5">
                          <p className="text-[11px] text-muted-foreground">Steps</p>
                          <p className="mt-0.5 text-sm font-semibold tabular-nums">
                            {todaySteps.toLocaleString()}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border/50 bg-muted/40 p-2.5">
                          <p className="text-[11px] text-muted-foreground">Workouts</p>
                          <p className="mt-0.5 text-sm font-semibold tabular-nums">
                            {weekWorkouts}{' '}
                            <span className="font-normal text-muted-foreground">
                              / {healthTargets.weeklyWorkouts} wk
                            </span>
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full justify-between rounded-xl"
                        onClick={() => setActiveSection('Insights')}
                      >
                        Run executive briefing <ArrowRight className="size-3.5" />
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Standalone Shining Health & Spending Tier Card */}
                  {(() => {
                    const healthPts = Math.min(
                      50,
                      Math.round(
                        (readinessScore * 0.25) +
                          Math.min(1, todayProtein / Math.max(1, healthTargets.dailyProteinGrams)) * 10 +
                          Math.min(1, todayWaterMl / Math.max(1, healthTargets.dailyWaterMl)) * 10 +
                          Math.min(1, weekWorkouts / Math.max(1, healthTargets.weeklyWorkouts)) * 5
                      )
                    );
                    const dailyCapCents = Math.max(100, (profilePrefs.dailyBudgetTarget || 1500) * 100);
                    const spendRatio = todayExpenses / dailyCapCents;
                    const spendingPts = Math.max(
                      0,
                      Math.min(50, Math.round(50 - Math.max(0, spendRatio - 0.5) * 50))
                    );
                    const totalScore = Math.min(100, healthPts + spendingPts);

                    const tier =
                      totalScore >= 85
                        ? {
                            name: 'Platinum',
                            cardClass: 'border-cyan-200/90 bg-gradient-to-br from-cyan-50/90 via-white/85 to-emerald-100/80 text-cyan-950 shadow-[0_18px_45px_-16px_rgba(8,145,178,0.35),inset_0_1px_1px_rgba(255,255,255,0.95)]',
                            glowClass: 'bg-cyan-300/35',
                            pillClass: 'bg-gradient-to-r from-cyan-800 to-teal-700 text-white shadow-xs',
                            note: 'Elite recovery & disciplined spending rhythm.',
                          }
                        : totalScore >= 68
                          ? {
                              name: 'Gold',
                              cardClass: 'border-amber-200/90 bg-gradient-to-br from-amber-50/95 via-white/85 to-yellow-100/80 text-amber-950 shadow-[0_18px_45px_-16px_rgba(217,119,6,0.35),inset_0_1px_1px_rgba(255,255,255,0.95)]',
                              glowClass: 'bg-amber-300/35',
                              pillClass: 'bg-gradient-to-r from-amber-600 to-yellow-500 text-white shadow-xs',
                              note: 'Strong balance across vitality and daily budget.',
                            }
                          : totalScore >= 45
                            ? {
                                name: 'Silver',
                                cardClass: 'border-slate-200/90 bg-gradient-to-br from-slate-100/90 via-white/85 to-slate-200/70 text-slate-900 shadow-[0_18px_45px_-16px_rgba(71,85,105,0.28),inset_0_1px_1px_rgba(255,255,255,0.95)]',
                                glowClass: 'bg-slate-300/35',
                                pillClass: 'bg-gradient-to-r from-slate-700 to-slate-500 text-white shadow-xs',
                                note: 'Solid foundation—tighten spend or boost recovery to hit Gold.',
                              }
                            : {
                                name: 'Bronze',
                                cardClass: 'border-orange-200/90 bg-gradient-to-br from-orange-50/95 via-white/85 to-amber-100/75 text-orange-950 shadow-[0_18px_45px_-16px_rgba(194,65,12,0.3),inset_0_1px_1px_rgba(255,255,255,0.95)]',
                                glowClass: 'bg-orange-300/30',
                                pillClass: 'bg-gradient-to-r from-orange-700 to-amber-600 text-white shadow-xs',
                                note: 'Starter tier—log check-ins and stay under your daily spend cap.',
                              };

                    return (
                      <div className={`group relative overflow-hidden rounded-3xl border p-5 backdrop-blur-2xl transition duration-300 hover:-translate-y-0.5 ${tier.cardClass}`}>
                        <div className={`pointer-events-none absolute -right-10 -top-10 size-36 rounded-full blur-2xl transition duration-500 group-hover:scale-125 ${tier.glowClass}`} />
                        <div className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/55 to-transparent opacity-80 transition-transform duration-1000 group-hover:translate-x-[320%]" />
                        <div className="relative flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="grid size-8 place-items-center rounded-xl bg-white/75 text-[#11442B] shadow-2xs ring-1 ring-black/5">
                              <Sparkles className="size-4" />
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${tier.pillClass}`}>
                                  {tier.name} Tier
                                </span>
                                <span className="text-base font-bold tabular-nums">
                                  {totalScore} / 100
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] font-medium opacity-75">
                                Northstar Vitality & Spend Rating
                              </p>
                            </div>
                          </div>
                          <span className="rounded-full border border-white/70 bg-white/60 px-2.5 py-1 text-[11px] font-semibold tabular-nums backdrop-blur-md">
                            Health {healthPts}/50 · Spend {spendingPts}/50
                          </span>
                        </div>
                        <p className="relative mt-3 text-xs leading-relaxed opacity-85">
                          {tier.note}
                        </p>
                      </div>
                    );
                  })()}

                  </div>
              </div>
            </div>
          ) : activeSection === 'Profile Settings' ? (
            <div className="mx-auto max-w-3xl space-y-5 pb-24">
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        title="Click to upload profile photo"
                        aria-label="Upload profile photo"
                        className="group relative grid size-16 cursor-pointer place-items-center overflow-hidden rounded-full bg-[#d9f3e5] text-lg font-semibold text-[#1a5f47] ring-2 ring-[#11442B]/15 transition hover:ring-[#11442B]"
                      >
                        {profilePrefs.avatarDataUrl ? (
                          <img
                            src={profilePrefs.avatarDataUrl}
                            alt={effectiveName}
                            className="size-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition group-hover:opacity-100">
                          <Camera className="size-4" />
                        </span>
                      </button>
                      {profilePrefs.avatarDataUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProfilePrefs((p) => {
                              const updated = { ...p, avatarDataUrl: '' };
                              try {
                                window.localStorage.setItem('northstar_profile_prefs', JSON.stringify(updated));
                              } catch {}
                              return updated;
                            });
                          }}
                          title="Remove photo"
                          aria-label="Remove profile photo"
                          className="absolute -right-1 -top-1 grid size-5 cursor-pointer place-items-center rounded-full border border-border bg-background text-muted-foreground shadow-xs transition hover:text-destructive"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </div>
                    <div>
                      <CardTitle className="text-xl">{effectiveName}</CardTitle>
                      <CardDescription>
                        {profilePrefs.tagline || 'Personal intelligence workspace'}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveSection('Dashboard')}
                    >
                      Back to Dashboard
                    </Button>
                    <Button
                      size="sm"
                      className="bg-[#11442B] text-white hover:bg-[#175537]"
                      onClick={saveProfilePrefs}
                    >
                      {profileSavedToast ? (
                        <>
                          <Check className="mr-1.5 size-3.5" /> Saved
                        </>
                      ) : (
                        'Save Changes'
                      )}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 border-t pt-6">
                  <div>
                    <h3 className="mb-3 text-sm font-semibold">Personal Details</h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Display Name
                        </label>
                        <Input
                          value={profilePrefs.displayName}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({ ...p, displayName: e.target.value }))
                          }
                          placeholder="Your full name"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Personal Tagline / Role
                        </label>
                        <Input
                          value={profilePrefs.tagline}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({ ...p, tagline: e.target.value }))
                          }
                          placeholder="e.g. Building with clarity & momentum"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Email Address
                        </label>
                        <Input
                          type="email"
                          value={profilePrefs.email || viewer?.email || ''}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({ ...p, email: e.target.value }))
                          }
                          placeholder="you@example.com"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Location / City
                        </label>
                        <Input
                          value={profilePrefs.location}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({ ...p, location: e.target.value }))
                          }
                          placeholder="City, Country"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-5">
                    <h3 className="mb-3 text-sm font-semibold">Daily Targets & Schedule</h3>
                    <div className="grid gap-4 sm:grid-cols-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Sleep Goal (hrs)
                        </label>
                        <Input
                          type="number"
                          step="0.5"
                          min="4"
                          max="12"
                          value={profilePrefs.sleepTarget}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({
                              ...p,
                              sleepTarget: Number(e.target.value) || 7.5,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Focus Blocks / Day
                        </label>
                        <Input
                          type="number"
                          min="1"
                          max="10"
                          value={profilePrefs.focusTarget}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({
                              ...p,
                              focusTarget: Number(e.target.value) || 3,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Daily Spend Cap
                        </label>
                        <Input
                          type="number"
                          min="0"
                          step="100"
                          value={profilePrefs.dailyBudgetTarget}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({
                              ...p,
                              dailyBudgetTarget: Number(e.target.value) || 0,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">
                          Evening Review
                        </label>
                        <Input
                          type="time"
                          value={profilePrefs.reviewTime}
                          onChange={(e) =>
                            setProfilePrefs((p) => ({ ...p, reviewTime: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-5">
                    <h3 className="mb-1 text-sm font-semibold">Northstar AI Coach Tone</h3>
                    <p className="mb-3 text-xs text-muted-foreground">
                      Choose how Northstar frames daily briefings, check-ins, and coaching
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {(['Balanced', 'Direct', 'Supportive'] as const).map((style) => {
                        const active = profilePrefs.coachStyle === style;
                        return (
                          <button
                            key={style}
                            type="button"
                            onClick={() =>
                              setProfilePrefs((p) => ({ ...p, coachStyle: style }))
                            }
                            className={`rounded-xl border p-3 text-left transition ${
                              active
                                ? 'border-[#11442B] bg-[#d9f3e5]/50 text-[#11442B]'
                                : 'hover:bg-muted/50'
                            }`}
                          >
                            <p className="text-sm font-semibold">{style}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {style === 'Balanced'
                                ? 'Clear priorities with practical context'
                                : style === 'Direct'
                                  ? 'Concise, executive-style bullet points'
                                  : 'Encouraging nudges and pacing tips'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t pt-5">
                    <h3 className="mb-3 text-sm font-semibold">Notifications & Assistant</h3>
                    <div className="space-y-2.5">
                      {[
                        {
                          key: 'morningNudge' as const,
                          title: 'Morning Briefing Autopilot',
                          desc: 'Highlight daily priorities and readiness summary each morning',
                        },
                        {
                          key: 'eveningReminder' as const,
                          title: 'Evening Reflection Prompt',
                          desc: 'Show close-of-day review card at your scheduled review time',
                        },
                        {
                          key: 'autoVoiceSend' as const,
                          title: 'Instant Voice Command Send',
                          desc: 'Automatically send spoken prompts to Northstar AI Coach when you pause',
                        },
                      ].map((item) => {
                        const enabled = profilePrefs[item.key];
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-4 rounded-xl border p-3.5"
                          >
                            <div>
                              <p className="text-sm font-medium">{item.title}</p>
                              <p className="text-xs text-muted-foreground">{item.desc}</p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              onClick={() =>
                                setProfilePrefs((p) => ({ ...p, [item.key]: !p[item.key] }))
                              }
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition ${
                                enabled ? 'bg-[#11442B]' : 'bg-muted-foreground/30'
                              }`}
                            >
                              <span
                                className={`inline-block size-4 transform rounded-full bg-white transition ${
                                  enabled ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
                    <div>
                      <p className="text-sm font-medium">Account, Backup & Reset</p>
                      <p className="text-xs text-muted-foreground">
                        {viewer
                          ? `Connected as ${viewer.email}`
                          : 'Running in local personal mode'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const blob = new Blob(
                            [JSON.stringify({ profilePrefs, priorities, checkin }, null, 2)],
                            { type: 'application/json' }
                          );
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `northstar-backup-${new Date().toISOString().slice(0, 10)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        Export JSON
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const defaults = {
                            displayName: viewer?.displayName || '',
                            email: viewer?.email || '',
                            location: 'Tiruchirappalli, India',
                            tagline: 'Building with clarity & momentum',
                            avatarDataUrl: '',
                            sleepTarget: 7.5,
                            focusTarget: 3,
                            dailyBudgetTarget: 1500,
                            coachStyle: 'Balanced' as const,
                            reviewTime: '20:30',
                            morningNudge: true,
                            eveningReminder: true,
                            autoVoiceSend: true,
                          };
                          setProfilePrefs(defaults);
                          window.localStorage.setItem(
                            'northstar_profile_prefs',
                            JSON.stringify(defaults)
                          );
                        }}
                      >
                        Reset Defaults
                      </Button>
                      {viewer ? (
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="inline-flex h-9 cursor-pointer items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted"
                        >
                          Sign out
                        </button>
                      ) : (
                        <button
    type="button"
    onClick={() => { handleSignOut(); setAuthMode('signin'); }}
    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-white/40 bg-[#11442B]/90 px-4 text-sm font-medium text-white shadow-[0_8px_20px_-8px_rgba(17,68,43,0.5),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-xl transition hover:bg-[#11442B]"
  >
    <LogIn className="size-4" /> Sign in
  </button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
            <div className="mx-auto max-w-5xl space-y-5">
              <LifeWorkspace
                section={activeSection}
                signedIn={Boolean(viewer)}
                refreshKey={lifeRefreshKey}
                onDataChange={() => void refreshLife()}
                onOpenCheckin={() => {
                  setActiveSection('Dashboard');
                  setEditingCheckin(true);
                }}
                askCoach={(message) => {
                  setCoachOpen(true);
                  void askCoach(undefined, message);
                }}
              />
            </div>
          )}

          <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
            <div className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-emerald-900/25 bg-[#16271f]/95 p-1.5 text-stone-100 shadow-[0_12px_30px_-12px_rgba(15,35,25,0.4)] backdrop-blur-md">
            <Button
              onClick={startVoice}
              size="icon-lg"
              className={`shrink-0 rounded-xl ${listening ? 'animate-pulse bg-red-500 text-white hover:bg-red-500/90' : 'bg-emerald-700 text-emerald-50 hover:bg-emerald-600'}`}
              title="Voice conversation"
              aria-label="Start voice conversation"
            >
              <Mic className="size-4" />
            </Button>
            <input
              ref={visionInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleVisionUpload(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              disabled={visionUploading}
              onClick={() => void openCamera()}
              title="Take live photo with camera"
              aria-label="Take live photo with camera"
              className="shrink-0 rounded-xl border-white/15 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white"
            >
              <Camera className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              disabled={visionUploading}
              onClick={() => visionInputRef.current?.click()}
              title="Upload receipt or meal image"
              aria-label="Upload receipt or meal image"
              className="shrink-0 rounded-xl border-white/15 bg-white/5 text-stone-200 hover:bg-white/10 hover:text-white"
            >
              <Upload className="size-4" />
            </Button>
            {cameraOpen && typeof document !== 'undefined' && createPortal(
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
                <div className="w-full max-w-md overflow-hidden rounded-2xl border bg-background shadow-xl">
                  <div className="flex items-center justify-between border-b px-4 py-3">
                    <span className="text-sm font-semibold">Capture Receipt or Meal</span>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={stopCamera}>
                      <X className="size-4" />
                    </Button>
                  </div>
                  <div className="relative aspect-video bg-black">
                    {cameraError ? (
                      <div className="flex h-full items-center justify-center p-4 text-center text-sm text-red-400">
                        {cameraError}
                      </div>
                    ) : (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
                    <Button type="button" variant="outline" onClick={stopCamera}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      disabled={Boolean(cameraError)}
                      onClick={captureSnapshot}
                    >
                      <Camera className="mr-1.5 size-4" />
                      Snap &amp; Analyze
                    </Button>
                  </div>
                </div>
              </div>,
              document.body
            )}
            <button
              onClick={() => setCoachOpen(true)}
              className="group flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1 text-left transition hover:bg-white/5"
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/30 text-emerald-300">
                <Sparkles className="size-3.5" />
              </span>
              <span className="truncate text-sm font-medium text-white">
                Ask Northstar AI Coach…
              </span>
            </button>
          </div>
          </div>

          {reviewOpen && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/25 p-4 backdrop-blur-sm">
              <Card className="w-full max-w-md shadow-2xl">
                <CardHeader>
                  <CardTitle>Evening review</CardTitle>
                  <CardDescription>
                    Close the loop so tomorrow starts clearly.
                  </CardDescription>
                  <CardAction>
                    <Button
                      onClick={() => setReviewOpen(false)}
                      variant="ghost"
                      size="icon"
                    >
                      <X />
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  <form onSubmit={saveReview} className="space-y-4">
                    <label className="block text-xs font-medium">
                      What was today’s biggest win?
                      <Input
                        className="mt-1"
                        value={reviewDraft.win}
                        onChange={(e) =>
                          setReviewDraft((d) => ({ ...d, win: e.target.value }))
                        }
                        required
                      />
                    </label>
                    <label className="block text-xs font-medium">
                      What should change tomorrow?
                      <Textarea
                        className="mt-1"
                        value={reviewDraft.reflection}
                        onChange={(e) =>
                          setReviewDraft((d) => ({
                            ...d,
                            reflection: e.target.value,
                          }))
                        }
                        required
                      />
                    </label>
                    <div>
                      <p className="mb-2 text-xs font-medium">Evening energy</p>
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <button
                            type="button"
                            key={score}
                            onClick={() =>
                              setReviewDraft((d) => ({ ...d, energy: score }))
                            }
                            className={`h-9 rounded-lg border text-sm ${reviewDraft.energy === score ? 'bg-primary text-primary-foreground' : 'bg-background'}`}
                          >
                            {score}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Button type="submit" className="w-full">
                      Save review & close the day
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}

          {focusActive && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-[#0d2f25]/70 p-4 backdrop-blur-md">
              <Card className="w-full max-w-lg overflow-hidden border-emerald-200 shadow-2xl">
                <CardHeader className="text-center">
                  <CardAction>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setFocusActive(false);
                        setFocusRunning(false);
                      }}
                      aria-label="Close focus session"
                    >
                      <X />
                    </Button>
                  </CardAction>
                  <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
                    <Sparkles />
                  </div>
                  <CardTitle className="text-2xl">Focus session</CardTitle>
                  <CardDescription>
                    {priorities.find((x) => !x.completed)?.title ||
                      'Your most important priority'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-center">
                  <div className="mx-auto grid size-56 place-items-center rounded-full border-[12px] border-emerald-100 bg-gradient-to-br from-white to-emerald-50 shadow-inner">
                    <div>
                      <p className="text-5xl font-semibold tabular-nums">
                        {String(Math.floor(focusRemaining / 60)).padStart(
                          2,
                          '0',
                        )}
                        :{String(focusRemaining % 60).padStart(2, '0')}
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {focusRemaining === 0
                          ? 'Session complete'
                          : 'Stay with one thing'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-6 flex justify-center gap-3">
                    <Button
                      size="lg"
                      onClick={() => setFocusRunning((value) => !value)}
                      disabled={focusRemaining === 0}
                    >
                      {focusRunning ? (
                        <>
                          <Pause />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play />
                          Resume
                        </>
                      )}
                    </Button>
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => {
                        setFocusActive(false);
                        setFocusRunning(false);
                      }}
                    >
                      End session
                    </Button>
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground">
                    You can close this session at any time. Your tasks remain
                    unchanged.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {coachOpen && (
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/20 p-3 backdrop-blur-sm sm:items-center">
              <Card className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl">
                <CardHeader className="border-b">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
                      <Sparkles className="size-4" />
                    </span>
                    <div>
                      <CardTitle>Northstar coach</CardTitle>
                      <CardDescription>
                        Personal guidance from today’s real context
                      </CardDescription>
                    </div>
                  </div>
                  <CardAction>
                    <Button
                      onClick={closeCoach}
                      variant="ghost"
                      size="icon"
                      aria-label="Close coach"
                    >
                      <X />
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="flex min-h-0 flex-1 flex-col p-0">
                  <div className="flex-1 space-y-3 overflow-y-auto p-5">
                    {voiceError && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        {voiceError}
                      </div>
                    )}
                    {coachMessages.map((message, index) => (
                      <div
                        key={index}
                        className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}
                        >
                          {message.text}
                        </div>
                      </div>
                    ))}
                    {coachBusy && (
                      <div className="w-fit rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                        Thinking through your day…
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t px-4 py-3">
                    {[
                      'What should I do next?',
                      'Replan my afternoon',
                      'Should I reduce my workout?',
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        onClick={() => void askCoach(undefined, prompt)}
                        className="rounded-full border bg-background px-3 py-1.5 text-xs hover:bg-muted"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={askCoach} className="flex gap-2 border-t p-4">
                    <Input
                      value={coachInput}
                      onChange={(event) => setCoachInput(event.target.value)}
                      placeholder="Ask about your day…"
                      maxLength={500}
                      aria-label="Message Northstar coach"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      disabled={!coachInput.trim() || coachBusy}
                      aria-label="Send message"
                    >
                      <Send />
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
