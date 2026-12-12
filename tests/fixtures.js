// Made-up FHIR data for the test examples page and the tests.
// NOT from the sandbox. Shapes follow the SMART Health IT (Synthea) records.
(function (root) {
  var RX = "http://www.nlm.nih.gov/research/umls/rxnorm";
  var SCT = "http://snomed.info/sct";
  function status(code) { return { coding: [{ code: code }] }; }
  function allergy(code, system, display, category, extra) {
    var a = { resourceType: "AllergyIntolerance", clinicalStatus: status("active"), verificationStatus: status("confirmed"),
      category: category ? [category] : undefined, code: { coding: [{ system: system, code: code, display: display }], text: display }, recordedDate: "2019-04-02" };
    for (var k in extra || {}) a[k] = extra[k];
    return a;
  }
  function med(code, display) {
    return { resourceType: "MedicationRequest", status: "active", intent: "order", authoredOn: "2024-03-11",
      medicationCodeableConcept: { coding: [{ system: RX, code: code, display: display }], text: display } };
  }
  var patient = function (given, family) { return { resourceType: "Patient", name: [{ use: "official", given: [given], family: family }], gender: "female", birthDate: "1971-06-14" }; };
  var ok = function (items) { return { ok: true, items: items, truncated: false }; };
  var meds = [med("834061", "Penicillin V Potassium 250 MG Oral Tablet"), med("310798", "Hydrochlorothiazide 25 MG Oral Tablet"), med("197361", "Cefuroxime 250 MG Oral Tablet")];

  root.Fixtures = [
    { title: "Allergies recorded, with conflicts",
      patient: patient("Test", "Example-One"),
      allergies: ok([allergy("7980", RX, "Penicillin V", "medication", { criticality: "high" }), allergy("256349002", SCT, "Peanut (substance)", "food")]),
      medications: ok(meds) },
    { title: "Explicit no known allergies",
      patient: patient("Test", "Example-Two"),
      allergies: ok([allergy("716186003", SCT, "No known allergy", null)]),
      medications: ok(meds.slice(1, 2)) },
    { title: "No allergy record found (unknown, not negative)",
      patient: patient("Test", "Example-Three"),
      allergies: ok([]),
      medications: ok(meds.slice(0, 2)) },
    { title: "Allergy read refused (403)",
      patient: patient("Test", "Example-Four"),
      allergies: { ok: false, status: 403, error: "Forbidden" },
      medications: ok(meds.slice(0, 2)) },
    { title: "Allergies recorded, medication read failed",
      patient: patient("Test", "Example-Five"),
      allergies: ok([allergy("7980", RX, "Penicillin V", "medication")]),
      medications: { ok: false, error: "Failed to fetch" } }
  ];
  if (typeof module !== "undefined" && module.exports) module.exports = root.Fixtures;
})(this);
