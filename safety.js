// Allergy and medication safety check.
// Pure functions: they take FHIR search results and return what the screen
// should say. No network calls here, so the same code runs in the app, on the
// labelled test examples page (examples.html) and in tests/safety.test.js.
(function (root) {
  "use strict";

  var RXNORM = "http://www.nlm.nih.gov/research/umls/rxnorm";
  var SNOMED = "http://snomed.info/sct";

  // SNOMED CT codes that mean "the patient has no known allergies" of some kind.
  // Only a record carrying one of these codes counts as a negative.
  var NO_KNOWN_ALLERGY = {
    "716186003": "No known allergy",
    "409137002": "No known drug allergy",
    "428607008": "No known environmental allergy",
    "429625007": "No known food allergy",
    "1003774007": "No known Hevea brasiliensis latex allergy",
    "1003775008": "No known insect allergy"
  };

  // Small, readable drug class table. A drug matches a class when its name
  // contains one of the listed ingredient names. This is a demonstration list,
  // not a clinical knowledge base (see README "Limitations").
  var DRUG_CLASSES = [
    { name: "penicillins", members: ["penicillin", "amoxicillin", "ampicillin", "piperacillin", "nafcillin", "oxacillin", "dicloxacillin"] },
    { name: "cephalosporins", members: ["cephalexin", "cefalexin", "cefazolin", "cefuroxime", "ceftriaxone", "cefdinir", "cefepime", "cefaclor"] },
    { name: "sulfonamide antibiotics", members: ["sulfamethoxazole", "sulfadiazine", "sulfisoxazole"] },
    { name: "NSAIDs", members: ["aspirin", "ibuprofen", "naproxen", "diclofenac", "ketorolac", "meloxicam", "celecoxib", "indomethacin"] }
  ];

  // Cross-class pairs worth a weaker "possible cross-reactivity" flag.
  var CROSS_REACTIVE = [["penicillins", "cephalosporins"]];

  // Words that are not part of a substance name.
  var FILLER = ["allergy", "allergic", "to", "intolerance", "of", "the", "and", "oral", "tablet", "capsule", "injection", "solution", "suspension", "mg", "ml", "hr", "substance", "product", "containing",
    "sodium", "potassium", "calcium", "hydrochloride", "chloride", "sulfate", "acetate", "citrate", "release", "extended", "delayed", "chewable", "topical", "cream", "patch", "inhaler", "metered", "dose", "actuat", "hour", "unit", "units"];

  // ---------- small helpers ----------

  function codings(concept) {
    return (concept && Array.isArray(concept.coding)) ? concept.coding : [];
  }

  function conceptText(concept) {
    if (!concept) return "";
    if (concept.text) return concept.text;
    var first = codings(concept)[0];
    return (first && (first.display || first.code)) || "";
  }

  // Every name a concept carries: its text plus each coding's display.
  // Joined into one string so a code display ("Sulfamethoxazole") counts
  // even when the text is a group name ("Sulfonamide (Sulfa) antibiotics").
  function allNames(concept) {
    var names = [];
    if (concept && concept.text) names.push(concept.text);
    codings(concept).forEach(function (c) { if (c.display) names.push(c.display); });
    return names.join(" | ");
  }

  function words(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .split(/[^a-z]+/)
      .filter(function (w) { return w.length >= 4 && FILLER.indexOf(w) === -1; });
  }

  function statusCode(concept) {
    var first = codings(concept)[0];
    return first ? first.code : null;
  }

  function classesOf(text) {
    var lower = String(text || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ");
    return DRUG_CLASSES.filter(function (cls) {
      if (lower.indexOf(cls.name.toLowerCase()) !== -1) return true;
      return cls.members.some(function (m) { return lower.indexOf(m) !== -1; });
    }).map(function (cls) { return cls.name; });
  }

  // ---------- allergies ----------

  function isNoKnownAllergy(allergy) {
    return codings(allergy.code).some(function (c) {
      return (!c.system || c.system === SNOMED) && NO_KNOWN_ALLERGY.hasOwnProperty(c.code);
    });
  }

  // Decide whether an allergy record can be used for the check.
  // Returns null when usable, otherwise the reason it is left out.
  function allergyExclusion(allergy) {
    var verification = statusCode(allergy.verificationStatus);
    if (verification === "entered-in-error") return "entered in error";
    if (verification === "refuted") return "refuted";
    var clinical = statusCode(allergy.clinicalStatus);
    if (clinical === "inactive" || clinical === "resolved") return "clinical status " + clinical;
    return null;
  }

  function isDrugRelevant(allergy) {
    var cats = Array.isArray(allergy.category) ? allergy.category : [];
    // No category recorded: we cannot rule out a medication allergy, so check it.
    if (!cats.length) return true;
    return cats.indexOf("medication") !== -1 || cats.indexOf("biologic") !== -1;
  }

  // ---------- medications ----------

  function medicationConcept(request) {
    return request.medicationCodeableConcept || null;
  }

  function medicationName(request) {
    return conceptText(request.medicationCodeableConcept)
      || (request.medicationReference && request.medicationReference.display)
      || "Unnamed medication";
  }

  function isActiveRequest(request) {
    return !request.status || request.status === "active";
  }

  // ---------- matching ----------

  // Compare one allergy with one medication. Returns a match or null.
  // Rules, strongest first: same RxNorm code, shared ingredient word,
  // same drug class, known cross-reactive class.
  function matchAllergy(allergy, request) {
    var allergyName = allNames(allergy.code);
    var medName = allNames(medicationConcept(request)) || medicationName(request);

    var allergyRx = codings(allergy.code).filter(function (c) { return c.system === RXNORM; }).map(function (c) { return c.code; });
    var medRx = codings(medicationConcept(request)).filter(function (c) { return c.system === RXNORM; }).map(function (c) { return c.code; });
    var sharedRx = allergyRx.filter(function (code) { return medRx.indexOf(code) !== -1; });
    if (sharedRx.length) {
      return { rule: "same RxNorm code", detail: "RxNorm " + sharedRx[0], strength: "strong" };
    }

    var medWords = words(medName);
    var shared = words(allergyName).filter(function (w) { return medWords.indexOf(w) !== -1; });
    if (shared.length) {
      return { rule: "same ingredient name", detail: "\"" + shared[0] + "\" in both", strength: "strong" };
    }

    var allergyClasses = classesOf(allergyName);
    var medClasses = classesOf(medName);
    var sameClass = allergyClasses.filter(function (c) { return medClasses.indexOf(c) !== -1; });
    if (sameClass.length) {
      return { rule: "same drug class", detail: sameClass[0], strength: "moderate" };
    }

    for (var i = 0; i < CROSS_REACTIVE.length; i++) {
      var pair = CROSS_REACTIVE[i];
      if ((allergyClasses.indexOf(pair[0]) !== -1 && medClasses.indexOf(pair[1]) !== -1) ||
          (allergyClasses.indexOf(pair[1]) !== -1 && medClasses.indexOf(pair[0]) !== -1)) {
        return { rule: "possible cross-reactivity", detail: pair[0] + " and " + pair[1], strength: "weak" };
      }
    }
    return null;
  }

  // ---------- the whole check ----------

  // allergyResult and medResult are what readAll() in index.html returns for
  // each search: { ok: true, items: [...], truncated: bool }
  //            or { ok: false, error: "message", status: 403 }
  function assess(allergyResult, medResult) {
    var out = {
      allergyState: null,      // "read-failed" | "no-record" | "no-known-allergies" | "recorded"
      allergyError: null,
      medState: null,          // "read-failed" | "none-active" | "listed"
      medError: null,
      allergies: [],           // usable allergy records (not NKA)
      noKnown: [],             // NKA records
      excludedAllergies: [],   // [{ allergy, reason }]
      medications: [],         // active requests
      conflicts: [],           // [{ allergy, medication, rule, detail, strength }]
      checked: false,          // true only if both reads worked and comparison ran
      truncated: []            // resource types whose results were cut off
    };

    if (!allergyResult || !allergyResult.ok) {
      out.allergyState = "read-failed";
      out.allergyError = describeError(allergyResult);
    } else {
      if (allergyResult.truncated) out.truncated.push("AllergyIntolerance");
      allergyResult.items.forEach(function (a) {
        var reason = allergyExclusion(a);
        if (reason) { out.excludedAllergies.push({ allergy: a, reason: reason }); return; }
        if (isNoKnownAllergy(a)) { out.noKnown.push(a); return; }
        out.allergies.push(a);
      });
      if (out.allergies.length) out.allergyState = "recorded";
      else if (out.noKnown.length) out.allergyState = "no-known-allergies";
      else out.allergyState = "no-record";   // zero usable records is unknown, not negative
    }

    if (!medResult || !medResult.ok) {
      out.medState = "read-failed";
      out.medError = describeError(medResult);
    } else {
      if (medResult.truncated) out.truncated.push("MedicationRequest");
      out.medications = medResult.items.filter(isActiveRequest);
      out.medState = out.medications.length ? "listed" : "none-active";
    }

    // Only compare when both lists are real.
    if (out.allergyState === "recorded" && out.medState !== "read-failed") {
      out.checked = true;
      out.allergies.forEach(function (allergy) {
        out.medications.forEach(function (med) {
          var hit = matchAllergy(allergy, med);
          if (!hit) return;
          if (!isDrugRelevant(allergy)) return;
          out.conflicts.push({ allergy: allergy, medication: med, rule: hit.rule, detail: hit.detail, strength: hit.strength });
        });
      });
    } else if (out.allergyState === "no-known-allergies" && out.medState !== "read-failed") {
      out.checked = true;
    }
    return out;
  }

  function describeError(result) {
    if (!result) return "No response";
    var status = result.status;
    if (status === 401) return "Not signed in or the session expired (401).";
    if (status === 403) return "Access refused (403). The app may not have permission to read this.";
    if (status) return "The server answered " + status + ". " + (result.error || "");
    return result.error || "The request failed.";
  }

  var api = {
    assess: assess,
    matchAllergy: matchAllergy,
    isNoKnownAllergy: isNoKnownAllergy,
    conceptText: conceptText,
    medicationName: medicationName,
    NO_KNOWN_ALLERGY: NO_KNOWN_ALLERGY,
    DRUG_CLASSES: DRUG_CLASSES
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SafetyCheck = api;
})(this);
