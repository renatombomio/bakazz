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
});

test("participantsOf: únicos, sin el usuario actual, más recientes primero", () => {
  const list = [
    C("1", null, "2026-01-01T10:00:00Z", A("kakashi")),
    C("2", "1", "2026-01-01T11:00:00Z", A("obito")),
    C("3", "1", "2026-01-01T12:00:00Z", A("me")),
    C("4", "1", "2026-01-01T13:00:00Z", A("kakashi")),
  ];
  assert.deepEqual(participantsOf(list, "me").map((a) => a.id), ["kakashi", "obito"]);
});

test("findMentionQuery", () => {
  assert.deepEqual(findMentionQuery("hola @ob", 8), { query: "ob", start: 5 });
  assert.deepEqual(findMentionQuery("@", 1), { query: "", start: 0 });
  assert.deepEqual(findMentionQuery("jaja mira a @ob", 15), { query: "ob", start: 12 });
  assert.equal(findMentionQuery("correo@dominio", 14), null); // «@» pegado a una palabra
  assert.equal(findMentionQuery("hola @ob y más", 14), null); // cursor ya no está en la mención
  assert.deepEqual(findMentionQuery("hola @ob y más", 8), { query: "ob", start: 5 }); // cursor dentro
});

test("applyMention", () => {
  assert.deepEqual(applyMention("hola @ob", 8, 5, "obitouchiha"), { text: "hola @obitouchiha ", caret: 18 });
  // si ya hay un espacio después, no lo duplica
  assert.deepEqual(applyMention("hola @ob y", 8, 5, "obanai"), { text: "hola @obanai y", caret: 13 });
});

test("splitMentions: solo pinta como mención las validadas por el servidor", () => {
  const m = [{ username: "obitouchiha" }];
  assert.deepEqual(splitMentions("hola @obitouchiha, qué tal", m), [
    { type: "text", value: "hola " },
    { type: "mention", value: "@obitouchiha", username: "obitouchiha" },
    { type: "text", value: ", qué tal" },
  ]);
  assert.deepEqual(splitMentions("hola @fantasma", m), [{ type: "text", value: "hola @fantasma" }]);
  assert.deepEqual(splitMentions("sin menciones", []), [{ type: "text", value: "sin menciones" }]);
  // punto final de la frase no forma parte del usuario
  assert.deepEqual(splitMentions("gracias @obitouchiha.", m), [
    { type: "text", value: "gracias " },
    { type: "mention", value: "@obitouchiha", username: "obitouchiha" },
    { type: "text", value: "." },
  ]);
  // sin distinguir mayúsculas
  assert.equal(splitMentions("@ObitoUchiha", m)[0].type, "mention");
  // un correo no es una mención
  assert.deepEqual(splitMentions("a@obitouchiha.com", m), [{ type: "text", value: "a@obitouchiha.com" }]);
});

test("timeAgo", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  assert.equal(timeAgo("2026-12-04T11:59:50Z", now), "ahora");
  assert.equal(timeAgo("2026-12-04T11:47:00Z", now), "hace 13 minutos");
  assert.equal(timeAgo("2026-11-30T12:00:00Z", now), "hace 4 días");
  assert.equal(timeAgo("2026-12-04T11:47:00Z", now, "en"), "13 minutes ago");
});
