# Pro strategy: from personal swing app to something pros and programs use

Owner: `app-pm`. Written 2026-12-13. Answers the owner's question: *"How do I make this into an institutional-level
app that actual pro players can also use?"* Facts about other products are cited in [Sources](#sources); anything
marked *(estimate)* is my judgement, not a sourced number.

---

## 1. Recommendation (read this if nothing else)

**Don't try to become the institutional platform. Become the one thing pros and programs cannot get today: an
honest, validated, private swing measurement that sits next to the launch monitor and the stats they already have.**

1. **Pros will not switch tools; they add one.** Tour players and academies already have TrackMan/Foresight for ball
   and club, GEARS/K-Motion/force plates for biomechanics, V1/OnForm for coach video, Clippd/DECADE for stats
   ([1][5][6][9][11][12][13]). Every category has a funded incumbent. A swing app wins a seat only by doing one job
   better than all of them, and plugging into the rest.
2. **The job we can own: "phone video + launch monitor shot, fused, with error bars".** Nobody shows *this swing's*
   body numbers next to *this swing's* club path and face, with a published accuracy for each number. Sportsbox AI
   sells 3D from one phone video but publishes no peer-reviewed validation that I could find ([7][8]). General
   markerless pose is ~9–10° mean error against lab mocap ([10]). If we publish our own error per metric, measured
   against a 3D lab and a launch monitor, we are the only honest app in the category. That is what a tour coach trusts.
3. **Stay on-device for as long as possible.** It is our privacy story (no uploads, nothing to breach, minors-safe),
   it costs nothing to run, and it delays SOC 2 (roughly $10k–$90k in year one, [19]) until revenue justifies it.
4. **Sequence:** Phase 1 (no backend) makes it the best personal app for the owner *and* proves accuracy.
   Phase 2 adds a coach and player with the thinnest possible backend. Phase 3 (team/institution) is
   **optional and gated on Phase 2 traction**; the default plan for Phase 3 is to integrate with Clippd-style team
   platforms, not rebuild them.
5. **Cut / don't compete:** on-course stats platform (Arccos, Clippd, DECADE own it), ball-flight measurement (radar
   companies own it), full 3D lab biomechanics (GEARS/AMM own it), generic coach video marketplace (V1/OnForm/Skillest
   own it), team scoring and rankings (Clippd runs NCAA rankings, [11]).

**Biggest single next step:** run the validation study in §4 Phase 1 (M1.2). Every later phase depends on its numbers.

---

## 2. Who the users would be, what they lack today, who pays

| User | What they use today | What they'd need from us that the app lacks | Who pays | Willingness *(estimate)* |
|---|---|---|---|---|
| **Serious amateur** (the owner; +5 to scratch) | Arccos, a home launch monitor (R10/Mevo+), phone video | 240 fps analysis, launch monitor import, side-by-side, practice log, trend per club | The player | $10–16/mo is the market rate (Sportsbox Player $15.99/mo, OnForm Individual $9.99–14.99, V1 Plus $9.99) ([7][14]) |
| **Academy / private coach** | V1 Pro or OnForm (voice-over, telestration, remote lessons), TrackMan, sometimes Sportsbox Pro, pressure mat | Student roster, share a swing with notes, assign drills, see student's practice compliance, trust in the numbers | The coach (passes cost into lesson price) | $20–80/mo per seat (OnForm coach $19.99–59.99; Sportsbox Pro $79.99/mo; Sportsbox coach plan reported at $158/mo for 150 students) ([7][14]) |
| **College team** | Clippd for stats and NCAA scoring (150+ programs pay, [11]); DECADE for strategy (claims 100+ programs, [12]); TrackMan in the facility | Roster dashboard of swing metrics, coach-to-many workflow, data on athletes' own phones, privacy terms the athletic department's compliance office will sign | Athletic department budget | Program-level contract *(estimate: low thousands $/yr)*; slow procurement, security questionnaires |
| **Tour pro** | Personal coach + TrackMan (now even in tour practice rounds, [2]), 3D mocap sessions (all Cobra tour pros stored on GEARS, [5]), force plates, DECADE ([12]) | Nothing they'll *buy*. They'd use it only if their coach does, and only if it is fast, private and accurate | Nobody directly. Pros are reached **through their coach** | ~$0; treat as credibility, not revenue |

**Implication:** the buyer is the **coach**, not the pro. The pro is a credibility asset. Design Phase 2 for the coach.

---

## 3. The gap: today's app vs "institutional level"

What exists today (see `js/`): single-video, single-camera 2D pose (MediaPipe Pose, `js/pose.js`), swing phase
detection and 2D metrics in torso lengths (`js/analysis.js`), fault library and weekly plan (`js/coach.js`), manually
typed Arccos stats, IndexedDB storage, JSON backup `version: 1`. No accounts, no network.

| Area | Today | Institutional bar | Gap size |
|---|---|---|---|
| **Accuracy & validation** | Thresholds are "conservative starting points"; no measured error; synthetic tests only (`test/synthetic.mjs`) | Published per-metric error vs a reference (3D mocap for body, launch monitor for club path/tempo), test-retest repeatability, versioned model so numbers stay comparable over time | **Large, and the most important** |
| **Frame rate** | `trackVideo()` caps analysis at **60 fps** (`maxFps = 60` in `js/pose.js`), even when the source is 240 fps slow-mo | Impact-zone events need ≥240 fps. Note: recording works today because the file input hands off to the native camera; slow-mo from the camera roll is importable. The cap is ours | Small (Phase 1) |
| **Live in-app capture** | None (file input) | Tripod mode, auto-trigger on swing, burst of reps | Medium. Web camera capture on iOS is reportedly capped ~60 fps, maybe 120 ([17]); 240 fps live needs native |
| **Multi-camera / 3D** | One view per video; face-on and DTL analysed separately | Synced DTL + face-on of the same swing, or monocular 3D lift | Large. Two phones synced by audio/impact is feasible; true 3D needs calibration |
| **Club tracking** | Club path inferred from hands; README admits face/path not measurable | Shaft plane, clubhead path near impact | Large (needs a trained detector); **and** partly redundant with launch monitors. Prefer importing club data |
| **Integrations** | Arccos typed by hand | Launch monitor import per shot; stat platform link | Medium. See table below |
| **Coach–player workflow** | None | Share swing, telestration, voice-over, drill assignment, compliance view | Large, needs a backend (Phase 2) |
| **Team / roster** | None | Roster, permissions, aggregate dashboards, season reports | Large, Phase 3 |
| **Data ownership, privacy, security** | Best possible: nothing leaves the device | Once there's a server: GDPR (video of a person is personal data), COPPA for under-13 juniors (amended rule, compliance from 22 Apr 2026, and it now lists biometric identifiers incl. gait as personal information, [18]), college procurement questionnaires, eventually SOC 2 ([19]). *Uncertain:* whether FERPA applies to athletes' swing data shared via a vendor; needs counsel before Phase 3 | Zero today; grows with every server feature |
| **Reliability** | Static PWA, offline; per-frame seek is slow on long clips | Predictable processing time, no lost sessions, migration tests for stored data | Small–medium |

### Integrations: who actually lets you in

| Product | Public API? | Realistic route for us | Source |
|---|---|---|---|
| **TrackMan (golf)** | No public golf API found. The documented Data API is for TrackMan *baseball*, paid, by contract | **CSV export from TrackMan Performance Studio** (documented). Consumer TrackMan Golf app: no confirmed CSV export (user reviews ask for it) | [1][3] |
| **Foresight (GCQuad / FSX)** | No official API found | **CSV (Numeric) report export from FSX Pro**; FSX Pro Studio added shot data export (CSV/XML) | [15] |
| **FlightScope Mevo+** | No | **CSV export from myflightscope.com** (reported by users, not confirmed by FlightScope docs) | [16] |
| **Garmin R10** | No | **CSV export of range sessions in Garmin Golf app** (since app 2.10, per Garmin forum) | [20] |
| **GSPro Open Connect** | Yes, open local socket protocol (JSON) | A live shot feed on a PC sim setup; niche, Phase 2+ | [4] |
| **Arccos** | **Not public.** There is a partner "On-Course Data API" with SSO that Clippd uses; access is by partnership | Today: manual entry (our rule). Phase 2/3 business decision: **apply for partner access**. Never scrape | [21][22] |
| **Clippd** | No public API found | Partnership only; they integrate Arccos, Garmin, TrackMan (tests/combines) | [11][13] |
| **ShotLink (PGA TOUR)** | No; licensed via IMG Arena / negotiated deals | Out of scope | [23] |
| **GEARS / K-Motion / Swing Catalyst / BodiTrak** | No public APIs found *(uncertain: some studio software exports C3D/CSV; not verified)* | Use them as the **validation reference**, not as integrations | [5][6][24] |

**Takeaway:** launch monitor *file import* is open to us now and is where the value is (pair body motion with club
data per shot). Live APIs are mostly closed or partner-only.

---

## 4. Architecture this implies

### What stays on-device vs needs a backend

| Stays on-device (forever) | Needs a backend (Phase 2+) |
|---|---|
| Pose tracking, metrics, diagnosis, plan, club picker | Accounts and identity (coach, player, team roles) |
| Raw video (default) | Sharing a swing to a coach; coach replies (notes, voice-over) |
| Launch monitor CSV import and per-shot pairing | Sync across a player's devices |
| Validation results (shipped as static data) | Roster, assignments, team dashboards |
| Backup/export (stays the user's escape hatch) | Billing |

Principle: **the server stores what the user explicitly shares, nothing else.** Default share = metrics + a short
clip, not the whole library. Consider end-to-end encryption for shared clips (coach and player hold keys) so the
server never sees video; that shrinks the security scope considerably *(estimate; design needs review)*.

### Native vs PWA

| Need | PWA | Native (Swift/Kotlin, or Capacitor wrapper with native camera plugin) |
|---|---|---|
| Analyse imported 240 fps slow-mo | Yes (remove our 60 fps cap) | Yes |
| Live 240 fps capture in-app | No; iOS web capture reportedly ≤60–120 fps ([17]) | Yes (AVFoundation / Camera2) |
| Background processing while phone locked | No | Yes |
| Faster pose (GPU/Neural Engine) | WebGPU/WASM, OK | Core ML / NNAPI, faster |
| App Store presence (coaches expect it) | No | Yes |
| Zero-install, zero-cost distribution | Yes | No |

**Recommendation:** stay PWA through Phase 1. At the Phase 2 gate, wrap with **Capacitor** (keeps the JS engine and
`js/analysis.js` unchanged) and add a native camera plugin for 240 fps capture. Full native rewrite only if Phase 2
proves the market.

### ML upgrades (in order of value)

1. **Use what we have better:** run the `heavy` model on the impact window only, 240 fps around impact, 60 fps
   elsewhere; temporal smoothing tuned to golf. *(S–M)*
2. **Golf-specific fine-tune of the pose model** on labelled golf frames (hands/club occlusion at top and impact is
   where generic models fail). Needs a labelled dataset: start with the owner's swings + validation-study footage.
   *(L; needs a training pipeline off-device; the model still runs on-device.)*
3. **Club shaft / clubhead detector** (small detection or keypoint model). *(L.)* Deprioritise if users pair with a
   launch monitor, which measures club path and face far better than any phone ([3]).
4. **Two-view fusion (DTL + face-on)** with audio/impact sync, then monocular 3D lifting. *(L.)*

### Rough cost / effort picture *(estimates)*

| Item | Effort | Running cost |
|---|---|---|
| Phase 1 (all on-device) | ~8–12 builder-weeks with the agent team | ~$0 (GitHub Pages) + validation lab sessions (a few hundred to low thousands $) |
| Phase 2 backend (managed BaaS: Supabase or Firebase; object storage for clips) | ~12–20 builder-weeks incl. Capacitor app | Tens of $/mo at pilot scale; video storage dominates as it grows; Apple/Google developer accounts |
| Phase 2 legal | Privacy policy, terms, DPA template | ~$2k–10k one-off counsel |
| Phase 3 compliance | SOC 2 Type II, security questionnaire answers | ~$10k–90k year one, plus engineering time ([19]) |
| Golf pose fine-tune | 6–10 weeks of ML work + labelling | GPU hours, modest |

---

## 5. Phased plan with gates

### Phase 1: best personal app for the owner, no backend (now → ~3 months)

**Goal:** the owner uses it every practice; every number has a published error bar.

| Milestone | What to build | Owner agent | Effort |
|---|---|---|---|
| M1.1 High-fps analysis | Lift 60 fps cap; 240 fps analysis around impact; tempo from true frame timing | cv-engineer | S |
| M1.2 **Validation study** | Protocol below; publish `docs/validation.md` with MAE/bias per metric; show "±x" on each metric in the UI | cv-engineer, golf-coach, qa-tester | M |
| M1.3 Launch monitor import | CSV import for TrackMan TPS, Foresight FSX, Mevo+, Garmin R10; pair each shot to a swing by timestamp/order; show club path/face/attack next to body metrics | cv-engineer, ux-designer | M |
| M1.4 Side-by-side compare | Already in Next: two swings synced at address/top/impact | ux-designer | M |
| M1.5 Practice log + drill timer | Already in Next | ux-designer | M |
| M1.6 Data schema v2 | Per-shot record (video ref, pose metrics, LM data, model version); backup `version: 2` that still reads v1 | cv-engineer, qa-tester | S |

**Validation protocol (M1.2):**
- *Repeatability (no lab needed):* 20 swings, 2 phones side by side, same angle; report test-retest per metric.
- *Body accuracy:* one session at a studio with 3D mocap (GEARS/AMM/K-Vest; GEARS sessions are sold to the public at
  some studios, [25]) filmed simultaneously on phone DTL + face-on; compare spine angle, hip/shoulder turn, sway,
  head movement, early extension. Compare our error with the ~9–10° generic markerless baseline ([10]).
- *Club-path proxy:* 50 shots with a launch monitor; correlate our "over the top / stuck" hand-path call with
  measured club path. If correlation is weak, say so in the UI and prefer the launch monitor number.
- *Tempo:* frame-labelled 240 fps clips vs our detected address/top/impact.

**Success metrics:** owner records ≥3 sessions/week for 6 weeks; per-metric error published for 100% of displayed
metrics; ≥1 metric retired or relabelled because validation said it's unreliable (proves the process is honest);
owner's chosen fault metric trending toward target.

**Gate 1 decisions for the owner:**
1. **Ambition:** stay personal, or go to Phase 2 (coach + player)? Go only if the validation numbers are good enough
   that a coach would trust them (propose: body angles within ~5° of mocap on the metrics we keep).
2. **Open-source vs closed.** Open-source engine (MIT/Apache) builds trust with coaches and researchers and suits the
   "validated and honest" position; closed protects a future business. Middle path: open engine + validation data,
   closed coach/team service. *My lean: open the engine.*
3. **Arccos partner application** (business email to Arccos; no code until approved).

### Phase 2: coach + player (~3–6 months after Gate 1)

**Goal:** 5–10 real coaches each using it with ≥5 students, paying or committed to pay.

| Milestone | What to build | Effort |
|---|---|---|
| M2.1 Accounts + roles | Player, coach; invite link; managed BaaS | M |
| M2.2 Share a swing | Player sends clip + metrics + paired LM data; coach replies with telestration and voice-over (parity with V1/OnForm basics, [14]) | L |
| M2.3 Drill assignment + compliance | Coach assigns drills from `js/coach.js` library; player's practice log reports back | M |
| M2.4 Native wrapper | Capacitor app; 240 fps live capture, tripod auto-trigger | L |
| M2.5 Privacy baseline | Privacy policy, data export/delete, EU hosting option, age gate (no under-13 accounts until COPPA consent flow exists, [18]) | M |

**Success metrics:** ≥5 coaches active weekly for 8 weeks; ≥60% of shared swings get a coach reply within 48 h;
≥30% of students log the assigned drill; coaches rate metric trust ≥4/5.

**Gate 2 decisions:** backend provider (Supabase vs Firebase vs own); going native (Capacitor vs Swift rewrite);
pricing (propose free player tier, coach seat ~$30–50/mo, in line with market [7][14]); company/legal entity;
whether to store video server-side at all or only E2E-encrypted shared clips.

### Phase 3: team / institution (only if Gate 2 passes; 6–12 months)

**Goal:** 2–3 paid college or academy pilots.

| Milestone | What to build | Effort |
|---|---|---|
| M3.1 Roster + dashboards | Team view of swing metrics and drill compliance across players | L |
| M3.2 Org admin | Multi-coach orgs, permissions, audit log, SSO if asked | L |
| M3.3 Integrations | Export to/partner with Clippd-type platforms rather than duplicating stats; Arccos partner API if granted | M–L |
| M3.4 Compliance | Security questionnaire pack, DPA, SOC 2 Type I → Type II ([19]); counsel on FERPA/minors | L, $$ |
| M3.5 Golf-specific pose model + club detector | Trained on the accumulated (consented) labelled data | L |

**Success metrics:** 2 signed pilots; renewal intent; zero security incidents; dashboard used weekly by coaches.

**Gate 3 decisions:** raise money or stay bootstrapped; SOC 2 spend; partner vs build for team stats;
which segment to focus on (college vs academy).

---

## 6. Positioning

**Why a pro's coach would pick this over existing tools:**
1. **Published accuracy.** Every number shows its measured error. Competitors sell confidence; we sell evidence.
2. **Fusion per shot.** Body motion from video + club/ball data from *their* launch monitor, on the same swing, on
   the phone, in seconds. Launch monitors don't see the body; video apps don't see the club data.
3. **Private by default.** Nothing leaves the device unless shared; tour players and their teams care about swing
   footage leaking, and junior programs care about minors' data.
4. **Specific coaching output.** The fault library already gives feel, drill, reps and verification number; coaches
   can edit and assign it.
5. **Open and cheap.** Works with any phone and any launch monitor's export; no hardware to buy.

**Where not to compete:** ball-flight measurement; lab 3D biomechanics; force/pressure plates; on-course stat
collection and strokes-gained platforms; course strategy (DECADE); NCAA scoring; generic video marketplaces.
Integrate with or defer to all of them.

**Risks:** validation shows 2D is too noisy for key metrics (mitigation: cut those metrics, lean on fusion);
Sportsbox or V1 adds launch monitor fusion first (mitigation: speed, openness, published accuracy); launch monitor
export formats change (mitigation: tolerant parsers, fixtures in tests); coaches don't adopt without App Store
presence (mitigation: Capacitor at Gate 2).

---

## Sources

1. TrackMan Data API introduction (baseball): https://support.trackmanbaseball.com/hc/en-us/articles/5089419125403
2. PGA TOUR, real-time TrackMan data for tour pros in practice rounds (2023): https://www.pgatour.com/article/news/latest/2023/05/09/real-time-trackman-data-now-available-to-tour-pros-during-practice-rounds
3. TrackMan support, export CSV from TPS Shot Analysis: https://support.trackmangolf.com/hc/en-us/articles/12985883274139-Shot-Analysis-How-To-Export-A-CSV-File-From-TPS ; TrackMan Golf app (user reviews requesting CSV): https://apps.apple.com/us/app/trackman-golf/id1245413916
4. GSPro Open Connect v1 documentation: https://gsprogolf.com/GSProConnectV1.html
5. Golf.com on GEARS (tour players, Cobra staff on GEARS): https://golf.com/gear/gears-system-you-never-see-your-swing-same-again/
6. K-Motion K-Player pricing page: https://www.k-motion.com/?p=66899 ; Swing Catalyst plates: https://swingcatalyst.com/products/motion-plate , https://swingcatalyst.com/products/balance-plate
7. Sportsbox 3D Golf App Store listing: https://apps.apple.com/us/app/id1578921026 ; pricing via https://adapty.io/paywall-library/sportsbox-3d-golf/ ; coach plan via https://www.globalgolfpost.com/biz/sportsbox-ai-the-swing-from-all-angles/
8. Sportsbox accuracy: only a third-party webinar summary found, no peer-reviewed study (uncertain): https://golf.hier-im-netz.de/Knowledge-Base/Webinar-08-04-2024
9. DTU, evaluating monocular 3D pose models for golf: https://orbit.dtu.dk/en/publications/evaluating-current-state-of-monocular-3d-pose-models-for-golf/
10. Sports Engineering (2024), pose estimation vs marker-based mocap in sports (~9–10° mean error): https://link.springer.com/article/10.1007/s12283-024-00460-w
11. NBC Sports on Clippd and college golf (150+ paying programs): https://www.nbcsports.com/golf/news/clippd-hopes-to-help-college-golf-regain-confidence-momentum ; NCAA: https://www.ncaa.org/?p=1417
12. Golf.com on DECADE use by pros: https://golf.com/news/decade-stats-course-strategy-changing-how-pros-play/?amp=1 ; GolfLink on DECADE (50+ tour pros, 100+ colleges, company claims): https://golflink.com/instruction/what-is-decade-course-management-system
13. Golf Monthly Clippd review (integrations): https://www.golfmonthly.com/reviews/golf-tech-and-training-aids/clippd-review ; Clippd integrations list: https://community.clippd.com/showthread.php?p=258
14. OnForm App Store listing (plans): https://apps.apple.com/app/id1490334045 ; V1 Golf: https://apps.apple.com/us/app/v1-golf-golf-swing-analyzer/id349715369 ; V1 Pro: https://apps.apple.com/fi/app/v1-pro/id506014662
15. Foresight, exporting session reports from FSX Pro: https://help.foresightsports.com/hc/en-us/articles/4402402027155--Exporting-Session-Reports-FSX-Mobile-FSX-Pro-iPad
16. FlightScope export (user reports, unconfirmed): https://golfsimulatorforum.com/forum/flightscope/381511-help-with-export-files
17. WebKit bug 272393, iOS getUserMedia frame-rate limit: https://bugs.webkit.org/show_bug.cgi?id=272393
18. Amended COPPA Rule, Federal Register 22 Apr 2025: https://www.govinfo.gov/content/pkg/FR-2025-04-22/html/2025-05904.htm ; summary: https://www.lw.com/en/insights/2025/05/ftc-publishes-updates-to-coppa-rule
19. SOC 2 cost estimates (vendor sources): https://www.vanta.com/resources/what-does-a-soc-2-audit-cost , https://drata.com/blog/soc-2-audit-cost
20. Garmin forum, R10 range session CSV export: https://forums.garmin.com/outdoor-recreation/golf/f/approach-r10/271553/golf-sim-sessions-data-export
21. Arccos 2023 platform extensions (On-Course Data API with SSO for partners): https://www.arccosgolf.com/blogs/community/arccos-golf-announces-new-features-and-platform-extensions-for-2023
22. Clippd x Arccos integration: https://www.clippd.com/insights/post/clippd-to-become-first-platform-to-seamlessly-integrate-arccos-on-course-data
23. PGA TOUR / IMG Arena official data deal: https://www.legalsportsreport.com/35364/pga-tour-official-data-for-us-betting/ ; ShotLink on AWS: https://aws.amazon.com/sports/pgatour/shotlink-pro/
24. Penn State, force plates vs pressure plates in golf: https://golf.psu.edu/biomechanics-of-golf/3d-motion-analysis-systems/force-plates-and-pressure-plates
25. Example public GEARS session offer: https://www.groupon.com/deals/audens-golf-performance
