import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatClock,
  phaseDurationMs,
  sanitizeSettings,
  todayKey,
  usePomodoro,
} from "./pomodoro-store.ts";


function resetStore() {
  usePomodoro.setState({
    phase: "focus",
    status: "ready",
    endsAt: null,
    remainingMs: 25 * 60 * 1000,
    completedFocus: 0,
    focusDay: todayKey(),
    focusMsToday: 0,
    notice: null,
    settings: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      sessionsBeforeLong: 4,
      sound: false,
      autoStart: false,
      notify: false,
    },
    tasks: [],
  });
}

describe("pomodoro helpers", () => {
  it("formats the clock with ceiling seconds", () => {
    assert.equal(formatClock(25 * 60 * 1000), "25:00");
    assert.equal(formatClock(1), "0:01");
    assert.equal(formatClock(0), "0:00");
  });

  it("clamps invalid settings", () => {
    const settings = sanitizeSettings({
      focusMin: 0,
      shortBreakMin: 999,
      sessionsBeforeLong: 1,
    });
    assert.equal(settings.focusMin, 1);
    assert.equal(settings.shortBreakMin, 30);
    assert.equal(settings.sessionsBeforeLong, 2);
  });
});

describe("pomodoro store", () => {
  beforeEach(() => {
    resetStore();
  });

  it("starts, pauses, and keeps remaining time", () => {
    usePomodoro.getState().start();
    assert.equal(usePomodoro.getState().status, "running");
    usePomodoro.getState().pause();
    const paused = usePomodoro.getState();
    assert.equal(paused.status, "paused");
    assert.ok(paused.remainingMs > 24 * 60 * 1000);
    assert.equal(paused.endsAt, null);
  });

  it("moves to a short break after an early finish", () => {
    usePomodoro.getState().start();
    usePomodoro.getState().finishEarly();
    const state = usePomodoro.getState();
    assert.equal(state.phase, "shortBreak");
    assert.equal(state.status, "ready");
    assert.equal(state.completedFocus, 1);
    assert.equal(state.remainingMs, phaseDurationMs(state.settings, "shortBreak"));
  });

  it("skips a ready break without starting it first", () => {
    usePomodoro.getState().start();
    usePomodoro.getState().finishEarly();
    assert.equal(usePomodoro.getState().phase, "shortBreak");
    assert.equal(usePomodoro.getState().status, "ready");
    usePomodoro.getState().finishEarly();
    const state = usePomodoro.getState();
    assert.equal(state.phase, "focus");
    assert.equal(state.status, "ready");
    assert.equal(state.remainingMs, 25 * 60 * 1000);
  });

  it("uses a long break after the configured focus count", () => {
    for (let i = 0; i < 4; i++) {
      usePomodoro.getState().setPhase("focus");
      usePomodoro.getState().start();
      usePomodoro.getState().finishEarly();
      if (i < 3) usePomodoro.getState().finishEarly();
    }
    const state = usePomodoro.getState();
    assert.equal(state.completedFocus, 4);
    assert.equal(state.phase, "longBreak");
    assert.equal(state.remainingMs, 15 * 60 * 1000);
  });

  it("keeps elapsed time when duration changes while paused", () => {
    usePomodoro.setState({
      status: "paused",
      remainingMs: 24 * 60 * 1000 + 59 * 1000,
    });
    usePomodoro.getState().updateSetting("focusMin", 24);
    assert.equal(usePomodoro.getState().remainingMs, 23 * 60 * 1000 + 59 * 1000);
    usePomodoro.getState().updateSetting("focusMin", 25);
    assert.equal(usePomodoro.getState().remainingMs, 24 * 60 * 1000 + 59 * 1000);
  });

  it("returns to ready when a paused session is shortened to zero", () => {
    usePomodoro.setState({
      status: "paused",
      remainingMs: 30 * 1000,
    });
    usePomodoro.getState().updateSetting("focusMin", 1);
    const state = usePomodoro.getState();
    assert.equal(state.status, "ready");
    assert.equal(state.remainingMs, 60 * 1000);
    assert.equal(state.endsAt, null);
    assert.equal(state.settings.focusMin, 1);
  });

  it("resets remaining time when duration changes while ready", () => {
    usePomodoro.getState().updateSetting("focusMin", 10);
    assert.equal(usePomodoro.getState().remainingMs, 10 * 60 * 1000);
  });

  it("adds, toggles, and trims tasks", () => {
    usePomodoro.getState().addTask("  Viết   báo cáo  ");
    const task = usePomodoro.getState().tasks[0];
    assert.equal(task?.title, "Viết báo cáo");
    usePomodoro.getState().toggleTask(task!.id);
    assert.equal(usePomodoro.getState().tasks[0]?.done, true);
    usePomodoro.getState().clearDone();
    assert.equal(usePomodoro.getState().tasks.length, 0);
  });

  it("rolls daily focus minutes when the day changes", () => {
    usePomodoro.setState({ focusDay: "2020-01-01", focusMsToday: 45 * 60 * 1000 });
    usePomodoro.getState().rollDay();
    assert.equal(usePomodoro.getState().focusMsToday, 0);
    assert.equal(usePomodoro.getState().focusDay, todayKey());
  });
});
