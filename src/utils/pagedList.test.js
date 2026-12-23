import test from "node:test";
import assert from "node:assert/strict";

import { appendUnique, pageHasMore, rowKey } from "./pagedList.js";

test("rowKey separates notifications and messages with the same id", () => {
  assert.notEqual(rowKey({ kind: "message", id: 1 }), rowKey({ kind: "notification", id: 1 }));
  assert.equal(rowKey({ id: 7 }), "7");
});

test("appendUnique skips rows already shown", () => {
  const current = [{ id: 1 }, { id: 2 }];
  const next = appendUnique(current, [{ id: 2 }, { id: 3 }, { id: 3 }]);
  assert.deepEqual(next.map((item) => item.id), [1, 2, 3]);
});

test("appendUnique returns the same array when nothing is new", () => {
  const current = [{ id: 1 }];
  assert.equal(appendUnique(current, [{ id: 1 }]), current);
  assert.equal(appendUnique(current, []), current);
});

test("pageHasMore prefers has_more, then total, then page length", () => {
  assert.equal(pageHasMore({ has_more: false, total: 99 }, 10, 20, 20), false);
  assert.equal(pageHasMore({ total: 45 }, 40, 20, 20), true);
  assert.equal(pageHasMore({ total: 40 }, 40, 20, 20), false);
  assert.equal(pageHasMore({}, 20, 20, 20), true);
  assert.equal(pageHasMore({}, 25, 20, 5), false);
});
