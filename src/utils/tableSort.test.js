// Run with: npm run test:unit
import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_SORT, clampPage, nextSort, sortQuery, sortRows } from "./tableSort.js";

test("nextSort flips the same column and starts a new one at its first direction", () => {
  assert.deepEqual(nextSort(NO_SORT, "name"), { key: "name", dir: "asc" });
  assert.deepEqual(nextSort({ key: "name", dir: "asc" }, "name"), { key: "name", dir: "desc" });
  assert.deepEqual(nextSort({ key: "name", dir: "desc" }, "name"), { key: "name", dir: "asc" });
  assert.deepEqual(nextSort({ key: "name", dir: "desc" }, "date", "desc"), { key: "date", dir: "desc" });
});

test("sortQuery sends nothing until a column is chosen", () => {
  assert.deepEqual(sortQuery(NO_SORT), {});
  assert.deepEqual(sortQuery(null), {});
  assert.deepEqual(sortQuery({ key: "city", dir: "desc" }), { sort_by: "city", sort_dir: "desc" });
  assert.deepEqual(sortQuery({ key: "city", dir: "weird" }), { sort_by: "city", sort_dir: "asc" });
});

const ROWS = [
  { id: 1, name: "ravi", amount: "1100.00", date: "2026-12-01", note: null },
  { id: 2, name: "Anil", amount: 501, date: "2027-01-15", note: "b" },
  { id: 3, name: "mohan", amount: "21000", date: "2026-02-10", note: "a" },
];
const GETTERS = { name: (r) => r.name, amount: (r) => r.amount, date: (r) => r.date, note: (r) => r.note };
const ids = (rows) => rows.map((r) => r.id);

test("sortRows: text ignores case, numbers and dates sort by value", () => {
  assert.deepEqual(ids(sortRows(ROWS, { key: "name", dir: "asc" }, GETTERS)), [2, 3, 1]);
  assert.deepEqual(ids(sortRows(ROWS, { key: "amount", dir: "asc" }, GETTERS)), [2, 1, 3]);
  assert.deepEqual(ids(sortRows(ROWS, { key: "amount", dir: "desc" }, GETTERS)), [3, 1, 2]);
  assert.deepEqual(ids(sortRows(ROWS, { key: "date", dir: "desc" }, GETTERS)), [2, 1, 3]);
});

test("sortRows keeps empty values last and leaves the list alone without a sort", () => {
  assert.deepEqual(ids(sortRows(ROWS, { key: "note", dir: "asc" }, GETTERS)), [3, 2, 1]);
  assert.deepEqual(ids(sortRows(ROWS, { key: "note", dir: "desc" }, GETTERS)), [2, 3, 1]);
  assert.deepEqual(ids(sortRows(ROWS, NO_SORT, GETTERS)), [1, 2, 3]);
  assert.deepEqual(ids(sortRows(ROWS, { key: "unknown", dir: "asc" }, GETTERS)), [1, 2, 3]);
  assert.deepEqual(sortRows(null, { key: "name", dir: "asc" }, GETTERS), []);
});

test("clampPage keeps First/Last jumps inside the page range", () => {
  assert.equal(clampPage(0, 41), 1);
  assert.equal(clampPage(99, 41), 41);
  assert.equal(clampPage(3, 41), 3);
  assert.equal(clampPage(5, 0), 1);
});
