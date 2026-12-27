import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { colors } from "../src/tokens.ts";
import { workspaceTabs } from "../src/workspaceTabs.ts";
import { parseNotes } from "bearing-core";
import { appendObservations, history, newWorkspace, weekReading } from "../src/workspace.ts";

const read = path => readFileSync(new URL(path, import.meta.url), "utf-8");

function luminance(hex) {
  const channels = hex.match(/[\da-f]{2}/gi).map(channel => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

test("Text and selected controls meet AA contrast for default text size", () => {
  for (const [foreground, background] of [
    [colors.ink, colors.page], [colors.ink, colors.fog], [colors.muted, colors.page],
    [colors.muted, colors.fog], [colors.page, colors.ink],
  ]) {
    const sorted = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
    assert.ok((sorted[0] + 0.05) / (sorted[1] + 0.05) >= 4.5, foreground + " against " + background);
  }
});

test("Shared controls expose labels, roles, state, minimum targets and focus outlines", () => {
  const controls = read("../src/Controls.tsx");
  assert.match(controls, /accessibilityLabel=\{label\}/);
  assert.match(controls, /accessibilityRole=\{role\}/);
  assert.match(controls, /accessibilityState=\{\{ disabled, selected, expanded \}\}/);
  assert.equal(controls.match(/minHeight: 48/g).length, 2);
  assert.match(controls, /outlineWidth: 3/);
  assert.doesNotMatch(controls, /allowFontScaling=\{false\}/);
  assert.match(read("../src/VaultScreen.tsx"), /accessibilityLabel="Workspace navigation"/);
  assert.match(read("../src/Week.tsx"), /accessibilityLabel="Reading topics"/);
});

test("The four workspace tabs share one row with compact, bounded labels", () => {
  assert.deepEqual(workspaceTabs.map(tab => tab.label), ["Today", "History", "This week", "Profile"]);
  assert.ok(workspaceTabs.every(tab => tab.icon));
  const screen = read("../src/VaultScreen.tsx");
  assert.match(screen, /navigation: \{ flexDirection: "row", padding: 4, gap: 4,/);
  assert.match(screen, /label === "Profile" && \(page === "Privacy and security" \|\| page === "Body"\)/);
  const controls = read("../src/Controls.tsx");
  assert.match(controls, /tab: \{ flex: 1, minWidth: 48,/);
  assert.match(controls, /numberOfLines=\{icon \? 1/);
  assert.match(controls, /maxFontSizeMultiplier=\{icon \? 1\.2/);
  const tabWidth = (320 - 2 * 4 - 3 * 4) / workspaceTabs.length;
  assert.ok(tabWidth >= 48 && tabWidth - 2 >= 71);
});

test("The release sources have no direct network clients or analytics dependencies", () => {
  const sources = new URL("../src/", import.meta.url);
  for (const child of readdirSync(sources, { recursive: true }).filter(name => /\.tsx?$/.test(name))) {
    const code = read("../src/" + child.replaceAll("\\", "/"));
    assert.doesNotMatch(code, /\b(?:fetch\s*\(|new\s+(?:WebSocket|XMLHttpRequest)\s*\(|downloadFileAsync\s*\()/, child);
    assert.doesNotMatch(code, /from\s+["'](?:axios|firebase|@sentry|expo-updates|node:https?)/, child);
  }
  const config = JSON.parse(read("../app.json")).expo;
  assert.equal(config.updates.enabled, false);
  assert.equal(config.android.allowBackup, false);
  assert.ok(config.plugins.some(plugin => Array.isArray(plugin) && plugin[0] === "expo-sqlite" && plugin[1].useSQLCipher));
  const overlay = read("../plugins/withOfflineAndroidRelease.cjs");
  assert.match(overlay, /android.permission.INTERNET" tools:node="remove"/);
  assert.match(overlay, /android:usesCleartextTraffic="false"/);
  const dependencies = JSON.parse(read("../package.json")).dependencies;
  assert.doesNotMatch(Object.keys(dependencies).join(" "), /axios|firebase|analytics|sentry|expo-updates/);
});

test("Fictional onboarding, note review, history, and matching work while fetch is blocked", async t => {
  const denied = t.mock.method(globalThis, "fetch", () => { throw new Error("Network blocked"); });
  const today = "2026-12-14";
  const id = "00000000-0000-0000-0000-000000000001";
  const profile = newWorkspace({ id, dob: "1990-01" }, today);
  const proposals = parseNotes("2026-12-14: period started; heavy flow; I felt tired", today, "1900-01-01");
  let number = 0;
  const saved = appendObservations(profile, proposals.map(item => item.event), today, () => "offline-" + ++number, today, "extracted_text");
  assert.equal(history(saved).starts.length, 1);
  assert.ok(weekReading(saved, today).cards.some(card => card.id === "iron_pair"));
  assert.equal(denied.mock.callCount(), 0);
});
