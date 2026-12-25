import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isAuthScreen, isGuestOnlyAuthScreen, safeInternalPath } from "./paths.ts";

describe("auth screens", () => {
  test("forgot and reset are public, and only reset keeps a signed-in person", () => {
    for (const path of ["/login", "/signup", "/forgot", "/reset"]) {
      assert.equal(isAuthScreen(path), true);
    }
    assert.equal(isAuthScreen("/"), false);
    assert.equal(isAuthScreen("/reset/extra"), false);
    assert.equal(isGuestOnlyAuthScreen("/forgot"), true);
    assert.equal(isGuestOnlyAuthScreen("/login"), true);
    assert.equal(isGuestOnlyAuthScreen("/reset"), false);
  });

  test("post-login redirect only accepts internal paths", () => {
    assert.equal(safeInternalPath("/workout/new"), "/workout/new");
    assert.equal(safeInternalPath("/diario?dia=hoy"), "/diario?dia=hoy");
    assert.equal(safeInternalPath(null), "/");
    assert.equal(safeInternalPath(""), "/");
    assert.equal(safeInternalPath("https://evil.example"), "/");
    assert.equal(safeInternalPath("//evil.example"), "/");
    assert.equal(safeInternalPath("/\\evil.example"), "/");
    assert.equal(safeInternalPath("workout/new"), "/");
  });
});
