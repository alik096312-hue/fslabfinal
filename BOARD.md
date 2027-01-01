# Festival work board • festival branch

|ID and outcome|Acceptance|Owner (Codex workstream)|Depends on|State|
|-|-|-|-|-|
|P1 Critic can evaluate visibility|Unseen batches, repeatable Brier scores|Integration|starter|local review|
|P2 Director can guarantee playback|All stalls verified, refusal has witness|Planner|P1|building|
|P3 Desks share decisions|One commit per key, restore pending|API|P2|building|
|P4 Operator can see pending target|Three browser journeys|UI|P3|building|
|P5 Examiner can restart|Same data after replacement and authenticated smoke|Integration|P1–4|building|

Done requires code and documentation, independent expected observations, tests green, review of changes, deployed smoke and preserved evidence. External review and promotion are separate gates.

## Local review result

P1–P5 implemented and exercised locally on festival. P1 landed in 4c2c0bd. P5 instrumentation began in fc59485. P2–P4 integrated in 78dc64c. P2–P5 verification, CI and release corrections continued in 368ed8b, 5d1da26 and fc83e63. Status is local self-review complete, external review and approved promotion pending. No external board or PR was supplied.
