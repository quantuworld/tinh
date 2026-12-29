import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { playChime } from "./chime.ts";

export type Phase = "focus" | "shortBreak" | "longBreak";
export type RunStatus = "ready" | "running" | "paused";

export type Settings = {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  sessionsBeforeLong: number;
  sound: boolean;
  autoStart: boolean;
  notify: boolean;
};

export type Task = {
  id: string;
  title: string;
  done: boolean;
};

type PomodoroState = {
  phase: Phase;
  status: RunStatus;
  endsAt: number | null;
  remainingMs: number;
  completedFocus: number;
  focusDay: string;
  focusMsToday: number;
  notice: string | null;
  settings: Settings;
  tasks: Task[];
  start: () => void;
  pause: () => void;
  reset: () => void;
  setPhase: (phase: Phase) => void;
  tick: (now: number) => void;
  complete: () => void;
  finishEarly: () => void;
  rollDay: () => void;
  updateSetting: (key: keyof Settings, value: number | boolean) => void;
  addTask: (title: string) => void;
  toggleTask: (id: string) => void;
  removeTask: (id: string) => void;
  clearDone: () => void;
  clearTasks: () => void;
  resetCount: () => void;
};

const DEFAULT_SETTINGS: Settings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  sessionsBeforeLong: 4,
  sound: true,
  autoStart: false,
  notify: false,
};

function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function sanitizeSettings(input: Partial<Settings> | undefined): Settings {
  return {
    focusMin: clamp(input?.focusMin ?? DEFAULT_SETTINGS.focusMin, 1, 90),
    shortBreakMin: clamp(input?.shortBreakMin ?? DEFAULT_SETTINGS.shortBreakMin, 1, 30),
    longBreakMin: clamp(input?.longBreakMin ?? DEFAULT_SETTINGS.longBreakMin, 1, 45),
    sessionsBeforeLong: clamp(
      input?.sessionsBeforeLong ?? DEFAULT_SETTINGS.sessionsBeforeLong,
      2,
      8,
    ),
    sound: typeof input?.sound === "boolean" ? input.sound : DEFAULT_SETTINGS.sound,
    autoStart: typeof input?.autoStart === "boolean" ? input.autoStart : DEFAULT_SETTINGS.autoStart,
    notify: typeof input?.notify === "boolean" ? input.notify : DEFAULT_SETTINGS.notify,
  };
}

export function todayKey(now = Date.now()) {
  const date = new Date(now);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function notifyPhase(wasFocus: boolean, phase: Phase) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const title = wasFocus ? "Hết giờ tập trung" : "Hết giờ nghỉ";
  const body =
    phase === "focus"
      ? "Sẵn sàng làm việc tiếp."
      : phase === "longBreak"
        ? "Nghỉ dài một chút."
        : "Nghỉ ngắn một chút.";
  try {
    new Notification(title, { body });
  } catch {
    /* Trình duyệt có thể từ chối thông báo khi không có thao tác. */
  }
}

export function phaseDurationMs(settings: Settings, phase: Phase) {
  const minutes =
    phase === "focus"
      ? settings.focusMin
      : phase === "shortBreak"
        ? settings.shortBreakMin
        : settings.longBreakMin;
  return minutes * 60 * 1000;
}

export function formatClock(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function nextPhase(phase: Phase, completedFocus: number, every: number): Phase {
  if (phase !== "focus") return "focus";
  return completedFocus % every === 0 ? "longBreak" : "shortBreak";
}

const tickerHost = globalThis as { __tinhTimer?: number };

function syncTicker() {
  if (typeof window === "undefined") return;
  const running = usePomodoro.getState().status === "running";
  if (!running) {
    if (tickerHost.__tinhTimer != null) {
      window.clearInterval(tickerHost.__tinhTimer);
      tickerHost.__tinhTimer = undefined;
    }
    return;
  }
  if (tickerHost.__tinhTimer != null) return;
  tickerHost.__tinhTimer = window.setInterval(() => {
    usePomodoro.getState().tick(Date.now());
  }, 200);
}

function memoryStorage() {
  const mem = new Map<string, string>();
  return {
    getItem: (key: string) => mem.get(key) ?? null,
    setItem: (key: string, value: string) => {
      mem.set(key, value);
    },
    removeItem: (key: string) => {
      mem.delete(key);
    },
  };
}

export const usePomodoro = create<PomodoroState>()(
  persist(
    (set, get) => ({
      phase: "focus",
      status: "ready",
      endsAt: null,
      remainingMs: phaseDurationMs(DEFAULT_SETTINGS, "focus"),
      completedFocus: 0,
      focusDay: todayKey(),
      focusMsToday: 0,
      notice: null,
      settings: DEFAULT_SETTINGS,
      tasks: [],

      start: () => {
        const s = get();
        if (s.status === "running") return;
        const remainingMs =
          s.remainingMs > 0 ? s.remainingMs : phaseDurationMs(s.settings, s.phase);
        set({
          status: "running",
          remainingMs,
          endsAt: Date.now() + remainingMs,
          notice: null,
        });
        syncTicker();
      },

      pause: () => {
        const s = get();
        if (s.status !== "running" || s.endsAt == null) return;
        set({
          status: "paused",
          remainingMs: Math.max(0, s.endsAt - Date.now()),
          endsAt: null,
        });
        syncTicker();
      },

      reset: () => {
        const s = get();
        set({
          status: "ready",
          endsAt: null,
          remainingMs: phaseDurationMs(s.settings, s.phase),
          notice: null,
        });
        syncTicker();
      },

      setPhase: (phase) => {
        const s = get();
        if (s.status === "running") return;
        set({
          phase,
          status: "ready",
          endsAt: null,
          remainingMs: phaseDurationMs(s.settings, phase),
          notice: null,
        });
      },

      tick: (now) => {
        const s = get();
        if (s.status !== "running" || s.endsAt == null) return;
        const remainingMs = s.endsAt - now;
        if (remainingMs <= 0) {
          get().complete();
          return;
        }
        if (Math.abs(remainingMs - s.remainingMs) >= 100) set({ remainingMs });
      },

      complete: () => {
        const s = get();
        if (s.status !== "running") return;
        const wasFocus = s.phase === "focus";
        const total = phaseDurationMs(s.settings, s.phase);
        const remaining =
          s.endsAt != null ? Math.max(0, s.endsAt - Date.now()) : Math.max(0, s.remainingMs);
        const spent = Math.min(total, Math.max(0, total - remaining));
        const day = todayKey();
        const focusMsToday =
          (s.focusDay === day ? s.focusMsToday : 0) + (wasFocus ? spent : 0);
        const completedFocus = s.completedFocus + (wasFocus ? 1 : 0);
        const phase = nextPhase(s.phase, completedFocus, s.settings.sessionsBeforeLong);
        const notice = wasFocus
          ? phase === "longBreak"
            ? "Xong một chuỗi phiên. Nghỉ dài đã sẵn sàng."
            : "Phiên làm việc đã xong. Nghỉ ngắn đã sẵn sàng."
          : "Hết giờ nghỉ. Sẵn sàng tập trung tiếp.";
        const remainingMs = phaseDurationMs(s.settings, phase);
        const auto = s.settings.autoStart;
        set({
          status: auto ? "running" : "ready",
          phase,
          endsAt: auto ? Date.now() + remainingMs : null,
          remainingMs,
          completedFocus,
          focusDay: day,
          focusMsToday,
          notice,
        });
        syncTicker();
        if (s.settings.sound) playChime(wasFocus ? "focus" : "break");
        if (s.settings.notify) notifyPhase(wasFocus, phase);
      },

      finishEarly: () => {
        const s = get();
        if (s.status === "ready" && s.phase === "focus") return;
        if (s.status !== "running") {
          set({ status: "running", endsAt: Date.now() + Math.max(0, s.remainingMs) });
        }
        get().complete();
      },

      rollDay: () => {
        const day = todayKey();
        const s = get();
        if (s.focusDay !== day) set({ focusDay: day, focusMsToday: 0 });
      },

      updateSetting: (key, value) => {
        const s = get();
        const settings = sanitizeSettings({ ...s.settings, [key]: value } as Settings);
        let remainingMs = s.remainingMs;
        let endsAt = s.endsAt;
        const affects =
          (key === "focusMin" && s.phase === "focus") ||
          (key === "shortBreakMin" && s.phase === "shortBreak") ||
          (key === "longBreakMin" && s.phase === "longBreak");
        let status = s.status;
        if (affects) {
          const previous = phaseDurationMs(s.settings, s.phase);
          const cap = phaseDurationMs(settings, s.phase);
          if (s.status === "ready") remainingMs = cap;
          else {
            remainingMs = Math.min(cap, Math.max(0, remainingMs + (cap - previous)));
            if (s.status === "paused" && remainingMs <= 0) {
              status = "ready";
              remainingMs = cap;
              endsAt = null;
            } else if (s.status === "running") {
              endsAt = Date.now() + remainingMs;
            }
          }
        }
        set({ settings, remainingMs, endsAt, status });
        syncTicker();
      },

      addTask: (title) => {
        const name = title.trim().replace(/\s+/g, " ").slice(0, 120);
        if (!name) return;
        const tasks = get().tasks;
        if (tasks.length >= 40) return;
        set({
          tasks: [...tasks, { id: crypto.randomUUID(), title: name, done: false }],
        });
      },

      toggleTask: (id) => {
        set({
          tasks: get().tasks.map((task) =>
            task.id === id ? { ...task, done: !task.done } : task,
          ),
        });
      },

      removeTask: (id) => {
        set({ tasks: get().tasks.filter((task) => task.id !== id) });
      },

      clearDone: () => {
        set({ tasks: get().tasks.filter((task) => !task.done) });
      },

      clearTasks: () => set({ tasks: [] }),

      resetCount: () => set({ completedFocus: 0 }),
    }),
    {
      name: "tinh-pomodoro-v1",
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window === "undefined" ? memoryStorage() : localStorage,
      ),
      partialize: (s) => ({
        phase: s.phase,
        status: s.status,
        endsAt: s.endsAt,
        remainingMs: s.remainingMs,
        completedFocus: s.completedFocus,
        focusDay: s.focusDay,
        focusMsToday: s.focusMsToday,
        notice: s.notice,
        settings: s.settings,
        tasks: s.tasks,
      }),
      onRehydrateStorage: () => () => {
        const s = usePomodoro.getState();
        const settings = sanitizeSettings(s.settings);
        const phase: Phase =
          s.phase === "shortBreak" || s.phase === "longBreak" ? s.phase : "focus";
        const status: RunStatus =
          s.status === "running" || s.status === "paused" ? s.status : "ready";
        const tasks = (Array.isArray(s.tasks) ? s.tasks : [])
          .filter(
            (task) =>
              task &&
              typeof task.id === "string" &&
              typeof task.title === "string" &&
              typeof task.done === "boolean",
          )
          .slice(0, 40);
        const remainingMs =
          status === "ready"
            ? phaseDurationMs(settings, phase)
            : Math.max(0, Number.isFinite(s.remainingMs) ? s.remainingMs : 0);
        const endsAt =
          typeof s.endsAt === "number" && Number.isFinite(s.endsAt) ? s.endsAt : null;
        const day = todayKey();
        const sameDay = s.focusDay === day;
        let nextStatus = status;
        if (nextStatus === "running" && endsAt == null) {
          nextStatus = remainingMs > 0 ? "paused" : "ready";
        }
        usePomodoro.setState({
          settings,
          phase,
          status: nextStatus,
          endsAt: nextStatus === "running" ? endsAt : null,
          tasks,
          remainingMs:
            nextStatus === "ready" ? phaseDurationMs(settings, phase) : remainingMs,
          completedFocus: Math.max(0, Math.floor(s.completedFocus || 0)),
          focusDay: day,
          focusMsToday: sameDay ? Math.max(0, Math.floor(s.focusMsToday || 0)) : 0,
        });
        const next = usePomodoro.getState();
        if (next.status === "running") {
          if (next.endsAt == null || next.endsAt <= Date.now()) next.complete();
          else syncTicker();
        }
      },
    },
  ),
);
