# Assessment map

Evidence names are relative to evidence/. Pass refers to local checks only. Manual areas are expressly identified. See OPERATIONS.md for service prerequisites.

|PDF subcriterion|Implementation|Check|Evidence|Status|
|-|-|-|-|-|
|Desks 5|web/main.jsx|browser.cjs|browser-final.txt|Pass|
|Responsive, accessible 4|web/style.css|browser.cjs mobile|mobile.png|Mobile pass, no formal accessibility audit|
|Stage and four screens 5|web, stage|browser and caretaker|browser-final.txt|Pass|
|React forms and async 6|web|browser.cjs|browser-final.txt|Pass|
|Recovery and feedback 5|web, guard|API and browser|api.txt, sessions.txt, browser-final.txt|Pass|
|History and comparisons 5|journal, preview|field.cjs|premiere.json, encore.json|Pass|
|Motion 5|stage|npm test|tests.txt|Pass|
|Exact policy 8|stage|npm test|tests.txt|Pass|
|Optimal costs 4|stage|npm run evaluate|models.json|Pass|
|Revisions 3|editor, open|browser|browser-final.txt|Pass|
|Intact split 4|train.cjs|npm run train|../data/model.json|Pass|
|Calibration and evaluation 4|train.cjs|npm run train|../data/calibration-v2.json|Pass|
|Service model 4|stage|evaluate and festival|models.json, premiere-report.json|Pass|
|Placement and projection 4|stage|npm test|tests.txt|Pass|
|Certificates 5|verify|npm test|oracle.txt, rejection.txt|Pass|
|Repair and oracle 5|stage, verify|npm test|oracle.txt, rejection.txt|Pass|
|API role validation 5|main, show|api.test.cjs|api.txt|Pass|
|Transactions and locks 7|store, schema|DB checks|sql.txt|Pass|
|Command identity 4|store|api.test.cjs|api.txt|Pass|
|History and restore 4|replay|restore.sh|restore.txt|Pass|
|Distribution and cache 4|compose, store|exercise.cjs|exercise.json|Pass|
|Telemetry, alerts 5|ops|load.cjs --loss|loss.json, dashboard.png|Pass|
|Performance, recovery 5|load.cjs|npm run load|healthy.json, loss.json|Pass|
|Independent tests 5|tests, browser|npm test|tests.txt|Pass|
|Pipeline 5|.github|Actions|../RELEASE.md|Configured, external run pending|
|Deployment, rollback 4|release.sh|smoke|launch.txt, rollback.txt|Local only|
|Traceability 2|BOARD.md|git log|commits.txt|Local, no PR|
|Self-review 2|RELEASE.md|review|../RELEASE.md|AI self-review only|
|Decisions and AI 2|RELEASE.md|review|../RELEASE.md|AI self-review only|
|Practical UI 8|viva drill|live panel|OPERATIONS.md|pending panel|
|Practical server 12|viva drill|live panel|OPERATIONS.md|pending panel|

## Evidence index by paper section

- Pages 2–3. Run `node scripts/proofs.cjs`. See proofs/caretaker.json for the two exposures, proofs/comparisons.json for Manhattan and fixed sequences, and the score bundles for geometry, counts and costs.
- Pages 4–5. Run `node scripts/evaluate.cjs` and the optimal checker in docs/PLANNER.md. See models.json, oracle.txt, proofs/matinee-analysis.json, proofs/ferryman-analysis.json and rejection.txt. Use festival.cjs for premiere and preferred, tide.sh for encore. The three reports contain every decision and service lighting check. Critic.pdf provides print views.
- Page 6. See API.md, api.txt, sessions.txt, expiry.txt, postman.txt, sql.txt, restore.txt and the three replay JSON results. Use the commands in API.md and OPERATIONS.md.
- Page 7. See ../INCIDENT.md and ../OPERATIONS.md for alert thresholds, timing and reproducible drills. Use dashboard.png and telemetry.json with loss.json to trace a decision.
- Pages 8–9. See ../RELEASE.md, ../BOARD.md, build.txt, tests.txt, browser-final.txt, audit.json, image-scan.json, launch.txt, rollback.txt and final-smoke.txt. Formal external review and the individual defence are outstanding.
