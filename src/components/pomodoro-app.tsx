import { useEffect, useId, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Check, ChevronDown, Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { playChime, unlockAudio } from "@/lib/chime";
import {
  formatClock,
  phaseDurationMs,
  usePomodoro,
  type Phase,
  type RunStatus,
} from "@/lib/pomodoro-store";
import { cn } from "@/lib/utils";

const PHASES: { id: Phase; label: string }[] = [
  { id: "focus", label: "Làm việc" },
  { id: "shortBreak", label: "Nghỉ ngắn" },
  { id: "longBreak", label: "Nghỉ dài" },
];

function statusLabel(status: RunStatus, phase: Phase) {
  if (status === "running") return phase === "focus" ? "Đang tập trung" : "Đang nghỉ";
  if (status === "paused") return "Tạm dừng";
  return "Sẵn sàng";
}

function useStoreHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const unsub = usePomodoro.persist.onFinishHydration(() => setHydrated(true));
    void usePomodoro.persist.rehydrate().then(() => {
      usePomodoro.getState().rollDay();
      setHydrated(true);
    });
    return unsub;
  }, []);
  return hydrated;
}

function PomodoroEffects() {
  const status = usePomodoro((s) => s.status);
  const phase = usePomodoro((s) => s.phase);
  const remainingMs = usePomodoro((s) => s.remainingMs);

  useEffect(() => {
    const catchUp = () => usePomodoro.getState().tick(Date.now());
    const onVis = () => {
      if (document.visibilityState === "visible") catchUp();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", catchUp);
    window.addEventListener("focus", catchUp);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", catchUp);
      window.removeEventListener("focus", catchUp);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest("input, textarea, select, button, a, summary, [role='switch']")) return;
      event.preventDefault();
      if (!usePomodoro.persist.hasHydrated()) return;
      const store = usePomodoro.getState();
      if (store.status === "running") store.pause();
      else {
        unlockAudio();
        store.start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.title =
      status === "running"
        ? `${formatClock(remainingMs)} · ${phase === "focus" ? "Tập trung" : "Nghỉ"} · Tĩnh`
        : "Tĩnh";
  }, [status, phase, remainingMs]);

  return null;
}

function formatToday(ms: number) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} phút hôm nay`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} giờ hôm nay` : `${hours} giờ ${rest} phút hôm nay`;
}

function Header() {
  const completed = usePomodoro((s) => s.completedFocus);
  const focusMsToday = usePomodoro((s) => s.focusMsToday);
  return (
    <header className="flex items-end justify-between gap-4">
      <div>
        <p className="text-sm text-mute">Hẹn giờ Pomodoro</p>
        <h1 className="font-display text-3xl leading-none tracking-tight text-ink">Tĩnh</h1>
        <p className="mt-2 text-sm text-mute tabular-nums">{formatToday(focusMsToday)}</p>
      </div>
      <div className="flex items-baseline gap-2 rounded-full border border-line bg-panel px-4 py-2">
        <span className="font-display text-2xl leading-none tabular-nums text-ink">{completed}</span>
        <span className="text-sm text-mute">phiên</span>
        <span className="sr-only">Đã hoàn thành {completed} phiên tập trung</span>
      </div>
    </header>
  );
}

function ModeSwitch() {
  const phase = usePomodoro((s) => s.phase);
  const running = usePomodoro((s) => s.status === "running");
  const setPhase = usePomodoro((s) => s.setPhase);
  return (
    <div className="grid min-w-0 grid-cols-3 gap-1 rounded-full bg-wash p-1" role="group" aria-label="Chế độ">
      {PHASES.map((item) => {
        const active = phase === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            disabled={running && !active}
            onClick={() => setPhase(item.id)}
            className={cn(
              "press h-11 min-w-0 overflow-hidden rounded-full px-1 text-[12px] font-medium sm:px-2 sm:text-sm",
              active ? "bg-panel text-ink" : "text-mute hover:text-ink",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function ProgressRing() {
  const { remainingMs, status, phase, settings } = usePomodoro(
    useShallow((s) => ({
      remainingMs: s.remainingMs,
      status: s.status,
      phase: s.phase,
      settings: s.settings,
    })),
  );
  const total = phaseDurationMs(settings, phase);
  const remainingRatio = total <= 0 ? 0 : Math.min(1, Math.max(0, remainingMs) / total);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const label = statusLabel(status, phase);

  return (
    <div
      className="clock-ring relative"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={Math.round(total / 1000)}
      aria-valuenow={Math.max(0, Math.round(remainingMs / 1000))}
      aria-valuetext={`${formatClock(remainingMs)} còn lại, ${label}`}
    >
      <svg className="block h-auto w-full" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="2.5" className="text-line" stroke="currentColor" />
        {remainingRatio > 0.001 && (
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - remainingRatio)}
            transform="rotate(-90 50 50)"
            data-smooth={status === "running" ? "true" : "false"}
            className={cn("ring-arc", phase === "focus" ? "text-accent" : "text-rest")}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-8">
        <span
          className={cn(
            "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium",
            status === "running" && phase === "focus" && "bg-accent text-accent-fg",
            status === "running" && phase !== "focus" && "bg-rest text-accent-fg",
            status === "paused" && "bg-ink text-accent-fg",
            status === "ready" && "bg-wash text-ink",
          )}
        >
          <span
            className="live-dot size-1.5 rounded-full bg-current"
            data-live={status === "running" ? "true" : "false"}
          />
          {label}
        </span>
        <p className="clock text-ink">{formatClock(remainingMs)}</p>
        <p className="text-sm text-mute">còn lại</p>
      </div>
    </div>
  );
}

function SessionTrack() {
  const completed = usePomodoro((s) => s.completedFocus);
  const every = usePomodoro((s) => s.settings.sessionsBeforeLong);
  const phase = usePomodoro((s) => s.phase);
  const filled = phase === "longBreak" ? every : completed % every;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: every }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-2 rounded-full",
              index < filled ? (phase === "longBreak" ? "bg-rest" : "bg-accent") : "bg-line",
            )}
          />
        ))}
      </div>
      <p className="text-sm text-mute tabular-nums">
        {phase === "longBreak" ? "Đang trong nghỉ dài" : `${filled} / ${every} tới nghỉ dài`}
      </p>
    </div>
  );
}

function Controls() {
  const status = usePomodoro((s) => s.status);
  const phase = usePomodoro((s) => s.phase);
  const start = usePomodoro((s) => s.start);
  const pause = usePomodoro((s) => s.pause);
  const reset = usePomodoro((s) => s.reset);
  const finishEarly = usePomodoro((s) => s.finishEarly);
  const running = status === "running";
  return (
    <div className="grid grid-cols-3 gap-2">
      <Button
        variant={running ? "secondary" : "primary"}
        disabled={running}
        onClick={() => {
          unlockAudio();
          start();
        }}
      >
        {status === "paused" ? "Tiếp tục" : "Bắt đầu"}
      </Button>
      <Button variant={running ? "primary" : "secondary"} disabled={!running} onClick={pause}>
        Tạm dừng
      </Button>
      <Button variant="ghost" onClick={reset}>
        Đặt lại
      </Button>
      {(status !== "ready" || phase !== "focus") && (
        <Button variant="ghost" className="col-span-3" onClick={finishEarly}>
          {phase === "focus" ? "Kết thúc sớm" : "Bỏ qua nghỉ"}
        </Button>
      )}
    </div>
  );
}

function PrefSwitch({
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {hint ? <p className="text-sm text-mute">{hint}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onCheckedChange(!checked)}
        className="grid h-11 w-12 shrink-0 place-items-center"
      >
        <span
          className={cn(
            "relative h-7 w-12 overflow-hidden rounded-full transition-colors",
            checked ? "bg-accent" : "bg-line",
          )}
        >
          <span
            className={cn(
              "absolute top-1 size-5 rounded-full bg-panel transition-transform duration-150",
              checked ? "translate-x-6" : "translate-x-1",
            )}
          />
        </span>
      </button>
    </div>
  );
}

function Preferences() {
  const settings = usePomodoro((s) => s.settings);
  const update = usePomodoro((s) => s.updateSetting);

  return (
    <div className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Chuông khi hết giờ</p>
          <button
            type="button"
            className="mt-0.5 inline-flex min-h-11 items-center text-sm text-mute underline-offset-2 hover:text-ink hover:underline"
            onClick={() => {
              unlockAudio();
              playChime("focus");
            }}
          >
            Nghe thử
          </button>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.sound}
          aria-label="Chuông khi hết giờ"
          onClick={() => update("sound", !settings.sound)}
          className="grid h-11 w-12 shrink-0 place-items-center"
        >
          <span
            className={cn(
              "relative h-7 w-12 overflow-hidden rounded-full transition-colors",
              settings.sound ? "bg-accent" : "bg-line",
            )}
          >
            <span
              className={cn(
                "absolute top-1 size-5 rounded-full bg-panel transition-transform duration-150",
                settings.sound ? "translate-x-6" : "translate-x-1",
              )}
            />
          </span>
        </button>
      </div>
      <PrefSwitch
        label="Tự bắt đầu phiên sau"
        checked={settings.autoStart}
        onCheckedChange={(checked) => update("autoStart", checked)}
      />
      <PrefSwitch
        label="Thông báo trình duyệt"
        hint="Hiện khi bạn đang ở tab khác."
        checked={settings.notify}
        onCheckedChange={(checked) => {
          if (!checked) {
            update("notify", false);
            return;
          }
          if (typeof Notification === "undefined") {
            usePomodoro.setState({ notice: "Trình duyệt này không hỗ trợ thông báo." });
            return;
          }
          const grant =
            Notification.permission === "granted"
              ? Promise.resolve("granted" as NotificationPermission)
              : Notification.requestPermission();
          void grant.then((permission) => {
            if (permission !== "granted") {
              update("notify", false);
              usePomodoro.setState({ notice: "Chưa cấp quyền thông báo." });
              return;
            }
            update("notify", true);
          });
        }}
      />
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-sm text-mute tabular-nums">
          {value} {suffix}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="press grid size-11 place-items-center rounded-full border border-line text-ink hover:bg-wash disabled:opacity-40"
          aria-label={`Giảm ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="press grid size-11 place-items-center rounded-full border border-line text-ink hover:bg-wash disabled:opacity-40"
          aria-label={`Tăng ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function DurationSettings() {
  const settings = usePomodoro((s) => s.settings);
  const update = usePomodoro((s) => s.updateSetting);
  const completed = usePomodoro((s) => s.completedFocus);
  const resetCount = usePomodoro((s) => s.resetCount);
  return (
    <details className="group border-t border-line pt-4">
      <summary className="duration-summary flex min-h-12 items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-medium text-ink">Thời lượng</span>
          <span className="block text-sm text-mute tabular-nums">
            {settings.focusMin} · {settings.shortBreakMin} · {settings.longBreakMin} phút
          </span>
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-mute transition-transform duration-150 group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="mt-4 flex flex-col gap-4">
        <Stepper
          label="Phút làm việc"
          value={settings.focusMin}
          min={1}
          max={90}
          suffix="phút"
          onChange={(value) => update("focusMin", value)}
        />
        <Stepper
          label="Nghỉ ngắn"
          value={settings.shortBreakMin}
          min={1}
          max={30}
          suffix="phút"
          onChange={(value) => update("shortBreakMin", value)}
        />
        <Stepper
          label="Nghỉ dài"
          value={settings.longBreakMin}
          min={1}
          max={45}
          suffix="phút"
          onChange={(value) => update("longBreakMin", value)}
        />
        <Stepper
          label="Nghỉ dài sau"
          value={settings.sessionsBeforeLong}
          min={2}
          max={8}
          suffix="phiên"
          onChange={(value) => update("sessionsBeforeLong", value)}
        />
        <Button variant="ghost" disabled={completed === 0} onClick={resetCount}>
          Đặt lại số phiên
        </Button>
      </div>
    </details>
  );
}

function TimerCard() {
  const status = usePomodoro((s) => s.status);
  const phase = usePomodoro((s) => s.phase);
  const notice = usePomodoro((s) => s.notice);
  return (
    <article
      className="timer-card panel flex min-w-0 w-full flex-col gap-5 p-4 sm:p-6"
      data-state={status}
      data-phase={phase === "focus" ? "focus" : "break"}
    >
      <ModeSwitch />
      <div className="flex justify-center">
        <ProgressRing />
      </div>
      <SessionTrack />
      <p className="min-h-6 text-center text-sm text-accent" aria-live="polite">
        {notice ?? ""}
      </p>
      <Controls />
      <Preferences />
      <DurationSettings />
      <p className="hidden text-center text-sm text-faint sm:block">Phím cách để bắt đầu hoặc tạm dừng</p>
    </article>
  );
}

function TaskCard() {
  const tasks = usePomodoro((s) => s.tasks);
  const addTask = usePomodoro((s) => s.addTask);
  const toggleTask = usePomodoro((s) => s.toggleTask);
  const removeTask = usePomodoro((s) => s.removeTask);
  const clearDone = usePomodoro((s) => s.clearDone);
  const clearTasks = usePomodoro((s) => s.clearTasks);
  const [draft, setDraft] = useState("");
  const inputId = useId();
  const open = tasks.filter((task) => !task.done).length;
  const done = tasks.length - open;
  const full = tasks.length >= 40;

  return (
    <section className="panel flex min-w-0 w-full flex-col gap-4 p-4 sm:p-6" aria-labelledby="tasks-heading">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id="tasks-heading" className="font-display text-2xl leading-none tracking-tight text-ink">
            Nhiệm vụ phiên này
          </h2>
          <p className="mt-2 text-sm text-mute">Giữ lại đến khi bạn xóa. Không tự mất khi hết giờ.</p>
        </div>
        <p className="shrink-0 text-sm text-mute tabular-nums">{open} còn lại</p>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          addTask(draft);
          setDraft("");
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Thêm việc
        </label>
        <input
          id={inputId}
          value={draft}
          maxLength={120}
          disabled={full}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={full ? "Đã đủ 40 việc" : "Thêm một việc"}
          className="h-12 min-w-0 flex-1 rounded-md border border-line bg-paper px-3 text-base text-ink outline-none placeholder:text-faint focus-visible:border-accent"
        />
        <Button type="submit" variant="secondary" disabled={!draft.trim() || full} className="px-5">
          Thêm
        </Button>
      </form>

      {tasks.length === 0 ? (
        <p className="rounded-md bg-wash px-4 py-6 text-sm text-mute">
          Chưa có việc. Ghi một việc bạn muốn xong trong phiên này.
        </p>
      ) : (
        <ul className="flex flex-col">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-1 border-t border-line">
              <button
                type="button"
                className="grid size-11 shrink-0 place-items-center"
                aria-pressed={task.done}
                aria-label={task.done ? `Mở lại ${task.title}` : `Xong ${task.title}`}
                onClick={() => toggleTask(task.id)}
              >
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-sm border",
                    task.done ? "border-accent bg-accent text-accent-fg" : "border-line bg-paper text-transparent",
                  )}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                </span>
              </button>
              <span
                className={cn(
                  "min-w-0 flex-1 text-sm break-words",
                  task.done ? "text-mute line-through" : "text-ink",
                )}
              >
                {task.title}
              </span>
              <button
                type="button"
                className="press grid size-11 shrink-0 place-items-center rounded-full text-mute hover:bg-wash hover:text-ink"
                aria-label={`Xóa ${task.title}`}
                onClick={() => removeTask(task.id)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {tasks.length > 0 && open === 0 && (
        <p className="text-sm text-mute">Mọi việc trong danh sách đã xong.</p>
      )}

      {tasks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {done > 0 && (
            <Button variant="ghost" className="h-11 px-4" onClick={clearDone}>
              Xóa việc đã xong
            </Button>
          )}
          <Button variant="ghost" className="h-11 px-4" onClick={clearTasks}>
            Xóa danh sách
          </Button>
        </div>
      )}
    </section>
  );
}

export function PomodoroApp() {
  const hydrated = useStoreHydrated();
  return (
    <main
      className="shell rise mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 px-4"
      data-hydrated={hydrated ? "true" : "false"}
    >
      <PomodoroEffects />
      {hydrated ? (
        <>
          <Header />
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2 lg:gap-6">
            <TimerCard />
            <TaskCard />
          </div>
        </>
      ) : (
        <div className="panel px-4 py-10 text-center text-sm text-mute" aria-live="polite">
          Đang tải phiên đã lưu…
        </div>
      )}
    </main>
  );
}
