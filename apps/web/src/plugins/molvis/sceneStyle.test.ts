import { describe, expect, it } from "@rstest/core";

import {
  BASE_FRAME_MS,
  colourByOptions,
  frameIntervalMs,
  playedFrame,
  stepFrame,
} from "./sceneStyle";

describe("playback", () => {
  it("scales the stage's frame interval by a positive speed", () => {
    expect(frameIntervalMs(1)).toBe(BASE_FRAME_MS);
    expect(frameIntervalMs(2)).toBe(BASE_FRAME_MS / 2);
    expect(frameIntervalMs(0.25)).toBe(BASE_FRAME_MS * 4);
    // Never divides by a non-positive speed.
    expect(frameIntervalMs(0)).toBe(BASE_FRAME_MS);
    expect(frameIntervalMs(-1)).toBe(BASE_FRAME_MS);
  });

  it("steps both ways round the trajectory", () => {
    expect(stepFrame(11, 12, 1)).toBe(0);
    expect(stepFrame(0, 12, -1)).toBe(11);
    expect(stepFrame(0, 0, 1)).toBe(0);
  });

  it("plays round when looping and ends on the last frame when not", () => {
    expect(playedFrame(0, 12, false)).toBe(1);
    expect(playedFrame(11, 12, true)).toBe(0);
    expect(playedFrame(11, 12, false)).toBeNull();
  });
});

describe("colourByOptions", () => {
  it("offers the element palette for every structure, and type only when it has the column", () => {
    expect(colourByOptions(["element", "x", "y", "z"])).toEqual([
      { value: "element", label: "Element" },
    ]);
    expect(colourByOptions(["type", "x"]).map((option) => option.value)).toEqual([
      "element",
      "type",
    ]);
  });
});
