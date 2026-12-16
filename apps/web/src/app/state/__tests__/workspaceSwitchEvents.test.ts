/**
 * Tests for workspaceSwitchEvents — the emit/subscribe contract that
 * `RemoteWorkspacesPanel` uses to tell long-lived SSE/EventSource
 * holders that the active workspace is about to swap.
 *
 * The test env is `node` (per rstest.config) — emit() short-circuits on
 * `typeof window === "undefined"`. We stub a minimal EventTarget-shaped
 * window on `globalThis` for the duration of the test so the
 * emit/listen path runs end-to-end.
 */

import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";

import {
  emitWorkspaceSwitching,
  onWorkspaceSwitching,
  type WorkspaceSwitchingDetail,
} from "../workspaceSwitchEvents";

const originalWindow = (globalThis as { window?: unknown }).window;

beforeEach(() => {
  // jsdom would be heavier; an EventTarget is the exact surface the
  // emit/subscribe pair uses, so the stub is faithful.
  const eventTarget = new EventTarget() as Window;
  (globalThis as { window: unknown }).window = eventTarget;
});

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window: unknown }).window = originalWindow;
  }
});

describe("workspaceSwitchEvents", () => {
  it("delivers the detail payload to subscribers", () => {
    const received: WorkspaceSwitchingDetail[] = [];
    onWorkspaceSwitching((detail) => received.push(detail));

    emitWorkspaceSwitching({ activeDescriptor: "hpc-2" });
    emitWorkspaceSwitching({ activeDescriptor: null });

    expect(received).toEqual([{ activeDescriptor: "hpc-2" }, { activeDescriptor: null }]);
  });

  it("unsubscribe removes the listener", () => {
    const received: string[] = [];
    const unsubscribe = onWorkspaceSwitching((d) => {
      received.push(d.activeDescriptor ?? "<null>");
    });

    emitWorkspaceSwitching({ activeDescriptor: "first" });
    unsubscribe();
    emitWorkspaceSwitching({ activeDescriptor: "second" });

    // Only the pre-unsubscribe event landed.
    expect(received).toEqual(["first"]);
  });

  it("emits and subscribes as no-ops when window is undefined (SSR-safe)", () => {
    // Tear down the stub to simulate an SSR / non-browser host.
    delete (globalThis as { window?: unknown }).window;

    const unsubscribe = onWorkspaceSwitching(() => {
      throw new Error("listener must not fire without window");
    });
    expect(() => emitWorkspaceSwitching({ activeDescriptor: "x" })).not.toThrow();
    expect(() => unsubscribe()).not.toThrow();
  });
});
