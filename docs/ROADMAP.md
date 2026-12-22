# Roadmap

Owner: `app-pm`. Now = in progress, Next = queued, Later = ideas. Strategy and phase gates: `docs/PRO-STRATEGY.md`.

Direction: **Phase 1** = best personal app for the owner, no backend, every metric validated with a published
error bar. **Phase 2** (coach + player, needs a backend) and **Phase 3** (team/institution) only after the owner
decides at each gate. Nothing in Now/Next needs a server, accounts or paid APIs.

Value: strokes saved (S) or time saved (T). Effort: S/M/L.

## Shipped (Dec 2026)
- **Claude coach** through the owner's data repo (no API key): checks RangeX numbers against the picture, reads swings frame by frame, answers
  questions, writes one brief and practice plan. `js/inbox.js`, `tools/inbox.mjs`.

## Now (Phase 1)
- **Learn from the coach** (cv-engineer): use `tracking` and `fault_checks` in the private results to find the metrics that are wrong on
  real swings, and fix or retire them. Value: S. Effort: S per round, once about 20 swings are in.
- **Validate on real swings** (cv-engineer, golf-coach): run 3–5 of the owner's real videos (both angles), check key
  frames by eye, tune thresholds in `diagnose()`. Value: S, wrong faults waste practice. Effort: S.
- **Host on GitHub Pages** so it installs on the phone. Value: T, usable at the range. Effort: S.
- **High-fps analysis** (cv-engineer): remove the 60 fps cap in `trackVideo()` (`js/pose.js`) for 120/240 fps
  slow-mo from the camera roll; full rate around impact, lower elsewhere to keep processing time down.
  Value: S, accurate impact/tempo. Effort: S. Acceptance: a 240 fps clip is analysed at 240 fps in the impact window;
  tempo matches frame-counted truth within 1 frame at 240 fps; processing time for a 5 s clip stays under 2x today's.

## Next (Phase 1)
- **Validation study** (cv-engineer, golf-coach, qa-tester): repeatability (2 phones, 20 swings), body accuracy vs a
  3D mocap session (GEARS/AMM/K-Vest), hand-path call vs launch monitor club path, tempo vs frame labels. Publish
  `docs/validation.md`; show "±x" per metric in the UI; relabel or retire metrics that fail. Value: S, trust in every
  number; prerequisite for Phase 2. Effort: M (+ lab session cost). Spec to write: `docs/specs/validation.md`.
- **Launch monitor CSV import** (cv-engineer, ux-designer): TrackMan Performance Studio, Foresight FSX, Mevo+,
  Garmin R10 exports the user saves themselves; pair each shot with a swing; show club path/face/attack next to body
  metrics. No live APIs. Value: S, fault diagnosis gets real club data. Effort: M. Spec: `docs/specs/lm-import.md`.
- **Data schema v2** (cv-engineer, qa-tester): per-shot record (video ref, metrics, launch monitor data, model
  version); backup `version: 2` that still imports `version: 1`. Value: enables the two above. Effort: S.
- **Side-by-side compare** (ux-designer, cv-engineer): two swings or two sessions synced at address/top/impact.
  Value: S, see the change. Effort: M.
- **Drill timer + practice log** (app-pm, ux-designer): run the weekly plan at the range, tick off blocks, log reps.
  Value: S+T, practice actually happens. Effort: M. (Later becomes the drill-compliance feed for coaches.)
- **Club-specific sessions** (golf-coach): separate targets and trends for driver vs irons. Value: S. Effort: S.
- **Swing-plane line** (cv-engineer): shaft-plane reference at address from the hands-to-ball line. Value: S. Effort: S.

## Later
Phase 1 ideas:
- **Arccos CSV import** from files the owner exports or requests from Arccos (no scraping). Effort: S.
- **Face-on + down-the-line pairing** of the same swing (sync by audio/impact). Effort: L.

Phase 2, coach + player (needs Gate 1 decision, see `docs/PRO-STRATEGY.md` §5):
- Accounts and roles on a managed backend; share a swing (clip + metrics + LM data) to a coach; coach telestration
  and voice-over; drill assignment and compliance; Capacitor native wrapper for 240 fps live capture; privacy
  baseline (policy, export/delete, age gate).

Phase 3, team/institution (needs Gate 2 decision):
- Roster dashboards, org admin and permissions, partner integrations (Arccos partner API if granted, Clippd-type
  platforms), SOC 2 / security questionnaires, golf-specific pose model and club detector.

## Decisions waiting on the owner
- Gate 1: stay personal or go to Phase 2; open-source the engine or not; apply to Arccos for partner API access.
- Gate 2: backend provider; Capacitor vs native rewrite; pricing; store video server-side or E2E-encrypted clips only.
- Gate 3: funding; SOC 2 spend; college vs academy focus.

## Cut / not building
On-course stat platform, ball-flight measurement, lab 3D biomechanics, force plates, course-strategy system
(the Strategy quiz and the club picker were removed in Dec 2026: Arccos covers club choice on the course),
team scoring/rankings, generic coach marketplace. We integrate with or defer to these.
