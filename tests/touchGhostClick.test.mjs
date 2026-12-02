import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { suppressNextGhostClick } from "../src/lib/touchGhostClick.mjs";

function createFakeTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn, capture) {
      const key = `${type}:${Boolean(capture)}`;
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
    },
    removeEventListener(type, fn, capture) {
      const key = `${type}:${Boolean(capture)}`;
      listeners.get(key)?.delete(fn);
    },
    dispatch(type, event = {}) {
      const key = `${type}:true`;
      for (const fn of [...(listeners.get(key) || [])]) {
        fn(event);
      }
      return event;
    },
    listenerCount(type) {
      return listeners.get(`${type}:true`)?.size || 0;
    },
  };
}

describe("suppressNextGhostClick", () => {
  it("absorbs a single trailing synthetic click after a touch pointerup", () => {
    const target = createFakeTarget();
    suppressNextGhostClick({ pointerType: "touch" }, { target, ttlMs: 500 });

    assert.equal(target.listenerCount("click"), 1);

    let prevented = false;
    let stopped = false;
    target.dispatch("click", {
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
    });

    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(target.listenerCount("click"), 0);
    assert.equal(target.listenerCount("pointerdown"), 0);
  });

  it("ignores mouse pointer events", () => {
    const target = createFakeTarget();
    suppressNextGhostClick({ pointerType: "mouse" }, { target, ttlMs: 500 });
    assert.equal(target.listenerCount("click"), 0);
  });

  it("cleans up on a new pointerdown so a real follow-up tap is never swallowed", () => {
    const target = createFakeTarget();
    suppressNextGhostClick({ nativeEvent: { pointerType: "touch" } }, { target, ttlMs: 500 });

    assert.equal(target.listenerCount("click"), 1);
    target.dispatch("pointerdown", { pointerType: "touch" });
    assert.equal(target.listenerCount("click"), 0);

    let prevented = false;
    target.dispatch("click", {
      preventDefault() {
        prevented = true;
      },
      stopPropagation() {},
    });
    assert.equal(prevented, false);
  });

  it("cleans up automatically after ttlMs if no synthetic click arrives", async () => {
    const target = createFakeTarget();
    suppressNextGhostClick({ pointerType: "touch" }, { target, ttlMs: 25 });
    assert.equal(target.listenerCount("click"), 1);

    await new Promise((r) => setTimeout(r, 45));
    assert.equal(target.listenerCount("click"), 0);
  });
});
