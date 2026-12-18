import assert from "node:assert/strict";
import test from "node:test";
import { createMobileQualityMonitor, initialMobileQuality } from "../src/mobileQuality.js";

test("uses hardware hints for the initial tier", () => {
  assert.equal(initialMobileQuality({ hardwareConcurrency: 2, deviceMemory: 8 }), 0);
  assert.equal(initialMobileQuality({ hardwareConcurrency: 8, deviceMemory: 4 }), 1);
  assert.equal(initialMobileQuality({}), 2);
});

test("degrades under sustained load and recovers with hysteresis", () => {
  const monitor = createMobileQualityMonitor(2);
  const levels = [];
  let time = 0;
  function frames(count, interval) {
    for (let index = 0; index < count; index++) {
      time += interval;
      const level = monitor.sample(time, "playing");
      if (level !== undefined) levels.push(level);
    }
  }
  frames(19, 65);
  assert.deepEqual(levels, []);
  frames(92, 65);
  assert.deepEqual(levels, [1, 0]);
  frames(120, 32);
  frames(250, 16);
  assert.deepEqual(levels, [1, 0]);
  frames(850, 16);
  assert.deepEqual(levels, [1, 0, 1, 2]);
});

test("ignores idle gaps and can recover at the tour's capped frame rate", () => {
  const monitor = createMobileQualityMonitor(0);
  for (let index = 0; index < 90; index++) {
    assert.equal(monitor.sample(index * 1000, "ready"), undefined);
  }
  const levels = [];
  for (let index = 0; index < 370; index++) {
    const level = monitor.sample(90_000 + index * 34, "ready");
    if (level !== undefined) levels.push(level);
  }
  assert.deepEqual(levels, [1, 2]);
});
