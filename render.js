// Draws the result of SafetyCheck.assess() on the page.
// Every value from the FHIR server goes in with textContent, never as HTML.
(function (root) {
  "use strict";
  var S = root.SafetyCheck;

  var ALLERGY_STATES = {
    "recorded": {
      tag: "Allergies recorded", cls: "recorded",
      text: "Active allergy records were found on the chart."
    },
    "no-known-allergies": {
      tag: "No known allergies (recorded)", cls: "nka",
      text: "The chart has an explicit record saying the patient has no known allergies. This is a recorded negative, not an assumption."
    },
    "no-record": {
      tag: "No allergy record found", cls: "unknown",
      text: "The allergy search worked but returned no usable records. Allergy status is unknown. This is NOT the same as \"no known allergies\": ask the patient and record the answer."
    },
    "read-failed": {
      tag: "Could not read allergies", cls: "failed",
      text: "The allergy search failed, so allergy status is unknown. Medications were not checked against allergies."
    }
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function recordedDate(resource) {
    var d = resource.recordedDate || resource.authoredOn || resource.onsetDateTime;
    return d ? String(d).slice(0, 10) : null;
  }

  function render(target, patient, result) {
    target.textContent = "";

    // ----- patient line -----
    if (patient) {
      target.appendChild(el("p", "identity", patientLine(patient)));
    }

    // ----- allergy state -----
    var state = ALLERGY_STATES[result.allergyState];
    var box = el("section", "state " + state.cls);
    box.setAttribute("aria-live", "polite");
    box.appendChild(el("span", "tag", state.tag));
    box.appendChild(el("p", null, state.text));
    if (result.allergyError) box.appendChild(el("p", "why", result.allergyError));

    if (result.allergies.length) {
      var list = el("ul");
      result.allergies.forEach(function (a) {
        var line = S.conceptText(a.code) || "Unnamed allergy";
        var cat = Array.isArray(a.category) && a.category.length ? a.category.join(", ") : "category not recorded";
        var li = el("li", null, line);
        li.appendChild(el("small", null, " " + cat + (a.criticality ? ", criticality " + a.criticality : "")));
        list.appendChild(li);
      });
      box.appendChild(list);
    }
    if (result.noKnown.length) {
      result.noKnown.forEach(function (a) {
        var date = recordedDate(a);
        var note = (S.conceptText(a.code) || "No known allergy") + (date ? ", recorded " + date : "");
        if (result.allergyState === "recorded") note += ". This conflicts with the allergies listed above; the chart needs review.";
        box.appendChild(el("p", "note", note));
      });
    }
    if (result.excludedAllergies.length) {
      var ex = el("p", "note", "Left out of the check: " + result.excludedAllergies.map(function (x) {
        return (S.conceptText(x.allergy.code) || "Unnamed") + " (" + x.reason + ")";
      }).join("; ") + ".");
      box.appendChild(ex);
    }
    target.appendChild(box);

    // ----- conflicts -----
    var conflicts = el("section", "conflicts");
    conflicts.appendChild(el("h2", null, "Possible conflicts"));
    if (!result.checked) {
      conflicts.appendChild(el("p", "unknown-text", result.medState === "read-failed"
        ? "Not checked: medication orders could not be read."
        : result.allergyState === "read-failed"
          ? "Not checked: allergies could not be read."
          : "Not checked: there is no allergy information to compare against."));
    } else if (!result.conflicts.length) {
      conflicts.appendChild(el("p", null, result.allergyState === "no-known-allergies"
        ? "None found. The chart records no known allergies."
        : "None found by this app's rules (RxNorm code, ingredient name, small drug class table). That is not proof of safety."));
    } else {
      result.conflicts.forEach(function (c) {
        var card = el("div", "conflict " + c.strength);
        var head = el("p");
        head.appendChild(el("strong", null, S.medicationName(c.medication)));
        head.appendChild(document.createTextNode(" may conflict with allergy to "));
        head.appendChild(el("strong", null, S.conceptText(c.allergy.code) || "unnamed substance"));
        card.appendChild(head);
        card.appendChild(el("small", null, "Rule: " + c.rule + " (" + c.detail + "). Match strength: " + c.strength + "."));
        conflicts.appendChild(card);
      });
    }
    target.appendChild(conflicts);

    // ----- medications -----
    var meds = el("section", "meds");
    meds.appendChild(el("h2", null, "Active medication orders"));
    if (result.medState === "read-failed") {
      meds.appendChild(el("p", "unknown-text", "Could not read medication orders. " + result.medError));
    } else if (result.medState === "none-active") {
      meds.appendChild(el("p", null, "The search worked and found no active medication orders."));
    } else {
      var flagged = result.conflicts.map(function (c) { return c.medication; });
      var ml = el("ul");
      result.medications.forEach(function (m) {
        var li = el("li", null, S.medicationName(m));
        var date = recordedDate(m);
        if (date) li.appendChild(el("small", null, " ordered " + date));
        if (flagged.indexOf(m) !== -1) li.appendChild(el("span", "flag", "flagged"));
        else if (!result.checked) li.appendChild(el("span", "unchecked", "not checked"));
        ml.appendChild(li);
      });
      meds.appendChild(ml);
    }
    target.appendChild(meds);

    if (result.truncated.length) {
      target.appendChild(el("p", "note", "Only the first page of results was read for " + result.truncated.join(" and ") + ". More records exist and were not checked."));
    }
  }

  function patientLine(patient) {
    var names = Array.isArray(patient.name) ? patient.name : [];
    var name = names.filter(function (n) { return n.use === "official"; })[0] || names[0];
    var shown = name ? (name.text || ((name.given || []).join(" ") + " " + (name.family || "")).trim()) : "";
    return [
      shown || "Name not recorded",
      patient.gender || "gender not recorded",
      patient.birthDate ? "born " + patient.birthDate : "birth date not recorded"
    ].join(" · ");
  }

  root.SafetyView = { render: render };
})(this);
