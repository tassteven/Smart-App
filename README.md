# Medication safety check (SMART on FHIR)

A clinician-facing SMART on FHIR app that runs on GitHub Pages. A clinician signs in to the SMART Health IT R4 sandbox and picks a synthetic patient. The app reads that patient's allergies and active medication orders, then flags any order that may conflict with a recorded allergy.

Its main job is to be honest about what it does not know. It tells apart four allergy states and never shows a missing or failed read as "no allergies":

| State | When | What the screen says |
| --- | --- | --- |
| Allergies recorded | One or more active allergy records | Lists them and checks every active order against them |
| No known allergies (recorded) | Only a record coded as "no known allergy" (SNOMED CT 716186003 and related) | A recorded negative, with its date |
| No allergy record found | The search worked and returned no usable records | Unknown, not negative. Medications are listed as "not checked" |
| Could not read allergies | Network error, 401 or 403 | Unknown, with the reason. Medications are listed as "not checked" |

Built on the course starter app. The starter's patient summary and SMART Health Link were replaced by this check.

## Launch it

**Live app:** https://tassteven.github.io/Smart-App/

1. Open https://tassteven.github.io/Smart-App/launch.html. The page sends you to the SMART Health IT sandbox.
2. In the sandbox, pick a patient from the list and approve access.
3. The sandbox sends you back to `index.html`, which shows the check.

Other ways in:

- https://tassteven.github.io/Smart-App/launch/launch.html opens the full patient browser, so you can pick any sandbox patient (for example one with allergies).
- From the [SMART App Launcher](https://launch.smarthealthit.org/), choose *Patient Standalone Launch*, FHIR R4, and use `https://tassteven.github.io/Smart-App/launch.html` as the App Launch URL. An `iss` on the query string overrides the default sandbox.
- https://tassteven.github.io/Smart-App/examples.html shows every state with made-up test patients. No sign-in. These are clearly labelled as test data.

### Run locally

Any static file server works, for example `python3 -m http.server 8000`, then open `http://localhost:8000/launch.html`. Logic tests: `node --test tests/safety.test.js` (Node 18 or newer).

### Publish

Settings, Pages, *Deploy from a branch*, `main`, `/ (root)`. `.nojekyll` makes Pages serve the files as they are.

## Files

| File | Purpose |
| --- | --- |
| `launch.html` | SMART step 1: `FHIR.oauth2.authorize()` |
| `launch/launch.html` | Same launch, with the full patient browser as a picker |
| `index.html` | SMART step 2: `FHIR.oauth2.ready()`, then the three FHIR reads |
| `safety.js` | The check itself: allergy state, matching rules. No network calls |
| `render.js` | Draws the result. Server values are inserted as text, never HTML |
| `examples.html`, `tests/fixtures.js` | Labelled test examples of every state |
| `tests/safety.test.js` | Node tests for the logic |
| `style.css`, `health.html`, `.nojekyll` | Styling, hosting smoke check, Pages config |

## Demo patients

Synthetic patients in the public SMART Health IT R4 sandbox, checked on 12 Dec 2026. Open https://tassteven.github.io/Smart-App/launch/launch.html and paste the id into the patient browser search, or pick them there. The sandbox is shared and public, so these records can change.

| State shown | Patient | Id | What you see |
| --- | --- | --- | --- |
| Allergies recorded, orders checked | Robert James Miller | `5095411` | Sulfa antibiotic allergy, 5 active orders, no conflict (ceftriaxone is not a sulfonamide) |
| Allergies recorded, no drug allergy | Dennis Durgan | `0ac13d55-d566-450a-aea0-f6a71f1ad73b` | Food and environment allergies, 6 active orders, none checked as conflicts |
| Drug allergy, no active orders | Penny Testpatient | `5095676` | Penicillin allergy, "no active medication orders" |
| No allergy record found | Bret Abdul Hayes | `2a89ee40-606f-4df2-9e77-80aeb1304f4f` | Unknown, not negative; 13 orders marked "not checked" |
| Refuted allergy left out | Robert Okafor | `5095712` | Penicillin record is refuted, so it is left out and status is unknown |

No sandbox patient has an explicit "no known allergies" record (searched for SNOMED 716186003, 409137002, 428607008, 429625007: zero results), and none with a drug allergy also has a conflicting active order. Those states, and a refused read, are shown on the [test examples page](https://tassteven.github.io/Smart-App/examples.html) with made-up patients.

## Requirement 1: Working app with a feature beyond the starter

The starter showed a patient summary. This app adds an allergy and medication conflict check with four explicit allergy states.

- Conflict check: `assess()` and `matchAllergy()` in `safety.js`.
- Matching rules, strongest first: same RxNorm code; same ingredient name in both (for example "penicillin"); same drug class from a short table (`DRUG_CLASSES` in `safety.js`); and one known cross-reactive pair (penicillins and cephalosporins), flagged as weak.
- Every flag shows which rule fired and its strength, and is worded "may conflict", so a clinician can judge it.
- Deployed on GitHub Pages at the link above.

## Requirement 2: FHIR data retrieval

`readAll()` in `index.html` makes three reads against the SMART Health IT R4 sandbox, all for the patient chosen at sign-in:

- `Patient` via `client.patient.read()`
- `AllergyIntolerance?patient={id}&_count=100`
- `MedicationRequest?patient={id}&status=active&_count=100`

`search()` in `index.html` returns `{ ok, items, truncated }` on success and `{ ok: false, status, error }` on failure.

## Requirement 3: SMART authorization

All of it is in `launch.html` (step 1) and the top of the script in `index.html` (step 2).

| Item | Value | Where |
| --- | --- | --- |
| Launch type | Standalone launch, patient picked during sign-in (`launch/patient`) | `launch.html` |
| `iss` | `https://launch.smarthealthit.org/v/r4/sim/<options>/fhir` (R4 sandbox); an `iss` query parameter overrides it | `launch.html`, `sandboxIss` |
| Client ID | `my_web_app` (public client, no secret) | `launch.html`, `clientId` |
| Scopes | `launch/patient openid fhirUser patient/Patient.read patient/AllergyIntolerance.read patient/MedicationRequest.read` | `launch.html`, `scope` |
| Redirect URI | `index.html` (fhirclient makes it absolute) | `launch.html`, `redirectUri` |
| `authorize()` | `FHIR.oauth2.authorize({...})` sends the browser to the sandbox authorize endpoint with state and PKCE | `launch.html` |
| `ready()` | `FHIR.oauth2.ready()` checks `state` and exchanges the authorization `code` for an access token at the token endpoint | `index.html` |

Flow: `launch.html` calls `authorize()`; the sandbox signs in and returns `?code=...&state=...` to `index.html`; `ready()` swaps the code for a token (authorization-code grant); every `client.request()` then carries the token.

## Requirement 4: Accurate display, missing data is not a negative

- **No allergy record is not "no known allergies".** Only a record coded as no known allergy (`NO_KNOWN_ALLERGY` in `safety.js`) becomes the green "No known allergies (recorded)" state. Zero records becomes the amber "No allergy record found, unknown" state (`assess()` in `safety.js`).
- **A failed read is not empty.** The starter's `search()` caught every error and returned `[]`, so a refused read showed "None recorded". Now a failure keeps its status and shows "Could not read allergies" with the reason (`search()` in `index.html`, `describeError()` in `safety.js`).
- **No check without data.** Conflicts are only computed when allergies are recorded and medications were read. Otherwise the screen says "Not checked" and marks each order "not checked" (`render.js`).
- **No false comfort.** "None found" says that it is only by this app's rules and not proof of safety.
- Allergies that are entered in error, refuted, inactive or resolved are listed as left out, with the reason. Food and environment allergies are listed but not matched against drugs.
- If a search has more results than one page, the screen says so.

## Requirement 5: Synthetic data, secrets, limitations

**Synthetic data.** All patient data comes from the public SMART Health IT sandbox, which holds synthetic (Synthea) patients. The test examples page uses made-up patients labelled as test data. No real patient data is used.

**Secrets.** The app is a public client: there is no client secret anywhere in the code. The authorization code is exchanged with PKCE. The access token stays in the browser's `sessionStorage` (fhirclient default) and is cleared on sign-out. There is no backend and nothing is sent anywhere except the sandbox. Scopes are read-only and limited to the three resource types used.

**Limitations.**

- Not clinical decision support. A demonstration on synthetic data only.
- Matching is RxNorm code, ingredient name and a small class table. It misses brand names, most combination products, drugs given as `medicationReference` without a display name, and most cross-reactivity. A real product would use a drug knowledge base.
- Only the first 100 records per search are read. The screen says when more exist.
- Synthea patients rarely have an explicit "no known allergies" record, so that state is also shown on the test examples page.
- Depends on the public sandbox being up. If it is down, the screen shows "Could not read".

## Requirement 6: Kill the Clipboard

Requirement 6: Not applicable. This app is clinician-facing, not patient-facing. The starter's SMART Health Link button was removed.
