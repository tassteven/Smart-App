// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const S = require("../safety.js");
const F = require("./fixtures.js");

test("recorded allergies flag penicillin and cephalosporin orders", () => {
  const r = S.assess(F[0].allergies, F[0].medications);
  assert.equal(r.allergyState, "recorded");
  assert.equal(r.checked, true);
  const names = r.conflicts.map(c => S.medicationName(c.medication) + " | " + c.rule);
  assert.deepEqual(names, [
    "Penicillin V Potassium 250 MG Oral Tablet | same ingredient name",
    "Cefuroxime 250 MG Oral Tablet | possible cross-reactivity"
  ]);
});

test("explicit NKA record is a recorded negative", () => {
  const r = S.assess(F[1].allergies, F[1].medications);
  assert.equal(r.allergyState, "no-known-allergies");
  assert.equal(r.conflicts.length, 0);
});

test("zero allergy records is unknown, not NKA, and nothing is checked", () => {
  const r = S.assess(F[2].allergies, F[2].medications);
  assert.equal(r.allergyState, "no-record");
  assert.equal(r.checked, false);
});

test("a refused allergy read is not shown as empty", () => {
  const r = S.assess(F[3].allergies, F[3].medications);
  assert.equal(r.allergyState, "read-failed");
  assert.match(r.allergyError, /403/);
  assert.equal(r.checked, false);
});

test("failed medication read means no conflict check", () => {
  const r = S.assess(F[4].allergies, F[4].medications);
  assert.equal(r.medState, "read-failed");
  assert.equal(r.checked, false);
});

test("entered-in-error and resolved allergies are left out", () => {
  const a = (code, clin, ver) => ({ code: { text: "Aspirin" }, clinicalStatus: { coding: [{ code: clin }] }, verificationStatus: { coding: [{ code: ver }] } });
  const r = S.assess({ ok: true, items: [a(1, "active", "entered-in-error"), a(2, "resolved", "confirmed")] }, { ok: true, items: [] });
  assert.equal(r.allergyState, "no-record");
  assert.equal(r.excludedAllergies.length, 2);
});

test("same RxNorm code matches", () => {
  const RX = "http://www.nlm.nih.gov/research/umls/rxnorm";
  const hit = S.matchAllergy({ code: { coding: [{ system: RX, code: "1191" }], text: "Aspirin" } },
    { medicationCodeableConcept: { coding: [{ system: RX, code: "1191" }], text: "ASA 81" } });
  assert.equal(hit.rule, "same RxNorm code");
});

test("food allergy does not flag a drug with a shared word", () => {
  const r = S.assess({ ok: true, items: [{ category: ["food"], code: { text: "Allergy to shellfish" } }] },
    { ok: true, items: [{ status: "active", medicationCodeableConcept: { text: "Shellfish extract" } }] });
  assert.equal(r.conflicts.length, 0);
});

test("salt names do not cause false matches", () => {
  const hit = S.matchAllergy({ code: { text: "Potassium chloride" } }, { medicationCodeableConcept: { text: "Losartan Potassium 50 MG" } });
  assert.equal(hit, null);
});
