import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMention, buildThread, codePointLength, findMentionQuery, participantsOf, rootIdOf, splitMentions, timeAgo,
} from "../../src/components/comments/lib.ts";

const A = (id: string, username = id) => ({ id, username });
const C = (id: string, parentId: string | null, createdAt: string, author = A("u1")) =>
  ({ id, parentId, createdAt, author, body: id });

test("codePointLength cuenta emojis como Postgres char_length", () => {
  assert.equal(codePointLength("nah 😢"), 5);
  assert.equal(codePointLength("😢".repeat(3)), 3);
  assert.equal("😢".length, 2); // la longitud UTF-16 NO sirve
});

test("rootIdOf: responder a una respuesta cuelga de la raíz", () => {
  assert.equal(rootIdOf(C("r", null, "2026-01-01")), "r");
  assert.equal(rootIdOf(C("x", "r", "2026-01-01")), "r");
});

test("buildThread: raíces recientes primero, respuestas cronológicas, sin límite de profundidad", () => {
  const list = [
    C("a", null, "2026-01-01T10:00:00Z"),
    C("b", null, "2026-01-02T10:00:00Z"),
    C("a3", "a", "2026-01-01T12:00:00Z"),
    C("a1", "a", "2026-01-01T10:30:00Z"),
    C("a2", "a", "2026-01-01T11:00:00Z"),
    C("a4", "a", "2026-01-01T13:00:00Z"),
  ];
  const t = buildThread(list);
  assert.deepEqual(t.map((n) => n.root.id), ["b", "a"]);
  assert.deepEqual(t[1].replies.map((r) => r.id), ["a1", "a2", "a3", "a4"]);
  assert.equal(t[0].replies.length, 0);
})
