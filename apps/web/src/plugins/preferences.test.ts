import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import {
  getPluginEnabledMap,
  isPluginEnabled,
  replacePluginEnabledMap,
  resetPluginPreferencesForTests,
  setPluginEnabled,
} from "@/plugins/preferences";

describe("plugin preferences", () => {
  beforeEach(() => {
    resetPluginPreferencesForTests();
  });

  afterEach(() => {
    resetPluginPreferencesForTests();
  });

  it("enables every plugin until it is toggled off, and back on", () => {
    expect(isPluginEnabled("workflow")).toBe(true);
    expect(getPluginEnabledMap()).toEqual({});
    setPluginEnabled("workflow", false);
    expect(isPluginEnabled("workflow")).toBe(false);
    expect(isPluginEnabled("molplot")).toBe(true);
    expect(getPluginEnabledMap()).toEqual({ workflow: false });
    setPluginEnabled("workflow", true);
    expect(isPluginEnabled("workflow")).toBe(true);
    expect(getPluginEnabledMap().workflow).toBe(true);
  });

  it("replacePluginEnabledMap overwrites the whole map", () => {
    replacePluginEnabledMap({ molq: false, molvis: false });
    expect(isPluginEnabled("molq")).toBe(false);
    expect(isPluginEnabled("molvis")).toBe(false);
    expect(isPluginEnabled("workflow")).toBe(true);
  });
});
