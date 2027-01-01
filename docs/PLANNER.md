# Reproducing the council check

From the project root with dependencies installed, run in Bash

```bash
npm run build
node --test tests/planner.test.cjs
node scripts/proofs.cjs
node scripts/verify.cjs --optimal evidence/proofs/{twins,ferryman,matinee,ferryman-toggle,concession,probe}.json
node scripts/verify.cjs evidence/proofs/tampered.json
```

The last command deliberately exits with a branch-count error at the opening. Omit `--optimal` for a faster check of legality, coverage and recorded policy values. The JSON bundle contains the opening score, model and graph. Check these inputs against the intended production before trusting the result. The verifier assumes valid score fields. It does not authenticate the author of a bundle.

## What the computation establishes

`src/stage.ts` enumerates distinct ordered poses, indexes them by exact three-screen bitmasks and counts distinct occupancy masks separately. Label order matters on return. Legal motion follows a unit grid edge or waits. Two such edges with distinct endpoints can only meet internally if they traverse the same edge in opposite directions. This explains the swap test. In a stalled outcome an entrant may collide with a label that failed to vacate its cell. The entire target then fails the guarantee.

The search memo lives inside one frozen score and lighting model. Its key contains beat, ordered pose and spent-stall flag. After a state passes validation, only its current wall is needed to validate the next exposure. The previous pose stays in the receipt for inspection. The worker's outer cache includes score and model contents.

At each target, every possible receipt adds its own rounded loss and the full requested energy to its own continuation pair. Select the lexicographic maximum over receipts and minimum over instructions. Numeric label order resolves exact ties. Every branch advances one tick, so induction from the zero-cost labelled closing pose proves the recurrence. For pruning, an individual label can cover at most one Manhattan unit per beat and all labels together at most two. A full execution still owes at least the weighted distance home. Pruning only strictly larger energy bounds preserves ties. Every root alternative is evaluated to report admissibility separately. The bundle includes memo values, all root alternative values, elapsed milliseconds and the process high-water resident memory in KiB. This memory includes the runtime and any other concurrent activity in that process.

`src/verify.ts` imports no search code. It checks midpoint positions on doubled coordinates, computes masks as sets and replays each branch. At a losing node one counterexample must cover each geometric target. A descendant with a `bound` represents a whole losing subtree. Choose full execution until the closing instruction. If the stall remains, cancel any necessary last move. This requires the no-stall history to reach labelled home by H−1. Even allowing travel through other cubes, no matching assignment can be reached at the cited beat and still return home within the travel budget. The verifier independently enumerates this domain. Every such chain ends with a missed image, missed home or earlier violation. The separate exhaustive oracle tries numeric targets in order, uses no distance or energy pruning and checks every chosen decision in a successful graph. Its size can grow rapidly. Use it offline. Test inputs use seed 301. Poses, rounded losses, energies and tie breaks must agree exactly.

## What to inspect

| Evidence under evidence/proofs | Observation with logit-2 |
|---|---|
| caretaker.json | A shifts from mark 0 to 1. B contributes 2 and C contributes 8. Full execution reveals the seal only in the union. A stall omits 1. The receipt tells us which exposure occurred. |
| twins.json | Only one of 35 opening instructions guarantees completion. Uninterrupted cost is (12, 1963). B stalling at beat 5 requires another vertical instruction and witnesses (14, 2044). |
| ferryman.json | One of 42 opening targets qualifies. The witness stalls A on beat 5 for (14, 1568). Energy takes priority even though the full run has higher loss at (12, 1679). |
| matinee-analysis.json | One occupied set, six label assignments per cue. Without stalls the cost is (12, 1731). With stalls the first cue fails. An independent enumeration of all opening actions and receipts proves a six-pixel lower bound, attained by the verified revision. |
| ferryman-toggle.json | Toggling East 0 on beat 2 destroys feasibility. Equal home poses cannot cancel a missed cue. |
| comparisons.json | The synthetic probe's greedy vertical opening [11,8] achieves (8,3000) without interruption. Even optimal recovery after that opening guarantees only (10,3032). Horizontal [5,14] guarantees (9,3515). A stall of A leaves [2,14]. Beat 2 adapts to [5,11] because fixed [8,11] would move A two units. Fixed completes five of nine branches. The adaptive policy completes nine. Both public fixed sequences finish all nine branches, though their preferred continuations can first change at beat 3. |

The repair search groups candidates by actual three-screen images, so every feasible edited script is represented. The cost is the sum of symmetric differences against the submitted masks. The opening instruction must induce a shared image for all outcomes if beat one is cued. The last two beats must show the home image on the path without any stall. A cue at either beat therefore has only one possible shared image. Removing later cues relaxes a prefix, so a failed prefix can safely prune all extensions. The minimum remaining edit count bounds each extension. Equal counts compare sorted numeric triples. Every completed candidate is tested as one script shared by all branches. This search is exponential in the worst case. Dense unfamiliar revisions can take substantially longer than the public cases.
