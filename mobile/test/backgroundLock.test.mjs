import assert from "node:assert/strict";
import { test } from "node:test";
import { backgroundLock, readLockDelay } from "../src/vault/backgroundLock.ts";

test("One second away keeps the vault open, three seconds away locks on resume", () => {
  let elapsed = 0;
  let locks = 0;
  const lifecycle = backgroundLock(() => locks++, () => elapsed);
  lifecycle.change("background", 2_000);
  elapsed = 1_000;
  lifecycle.change("active", 2_000);
  assert.equal(locks, 0);
  lifecycle.change("background", 2_000);
  elapsed = 4_000;
  lifecycle.change("active", 2_000);
  assert.equal(locks, 1);
});

test("Inactive interruptions and system dialogs do not lock", async () => {
  let elapsed = 0;
  let locks = 0;
  const lifecycle = backgroundLock(() => locks++, () => elapsed);
  lifecycle.change("inactive", 2_000);
  elapsed = 5_000;
  lifecycle.change("active", 2_000);
  await lifecycle.dialog(async () => {
    lifecycle.change("background", 2_000);
    elapsed = 10_000;
    lifecycle.change("active", 2_000);
  }, () => "active");
  assert.equal(locks, 0);
});

test("A dialog dismissal received before Android resumes stays exempt even with immediate lock", async () => {
  let locks = 0;
  const lifecycle = backgroundLock(() => locks++);
  await lifecycle.dialog(async () => lifecycle.change("background", 0), () => "background");
  lifecycle.change("background", 0);
  lifecycle.change("active", 0);
  assert.equal(locks, 0);
  lifecycle.change("background", 0);
  assert.equal(locks, 1);
});

test("The immediately setting locks once when entering the background", () => {
  let locks = 0;
  const lifecycle = backgroundLock(() => locks++);
  lifecycle.change("background", 0);
  lifecycle.change("active", 0);
  assert.equal(locks, 1);
  assert.equal(readLockDelay(0), 0);
  assert.equal(readLockDelay(42), 2_000);
});
