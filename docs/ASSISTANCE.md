# Agricultural Assistance

Seed, Fertilizer & Pesticide Distribution. The four pages (Give, Programs, Stock, History) stay. What changed is how a claim is counted: **one approved amount for each farmer, item, program and cycle**.

## Plan first, then give

| Status | Meaning |
|---|---|
| Draft | The office types items and rates, then chooses farmers and amounts. |
| Pending Review | Items and farmers are fixed. The Central Admin approves with the MAO number, or rejects it with a reason. |
| Rejected (saved as `Draft` with `reject_note`) | Correct it, then send it again. |
| Approved | Ready, but nothing can be given yet. |
| Ongoing (saved as `Active`) | Releases are allowed. |
| Temporarily Out of Stock, Completed, Closed, Cancelled | No release. |

`aid_plan_step` is the only way from one step to the next. A plan never changes the stock. Only `aid_release` does, by the amount really given.

The recommended amount is the verified area times the MAO rate. The office may lower it, or leave out a farmer who qualifies, with a written reason. It can never go above the rate. When the stock is short the office chooses: full amounts with a waiting list, or an equal share (need × available ÷ total need, rounded down to the smallest amount given, the steps left go to the largest remainders). The recommended amount, the approved amount and the reason are all kept. A shared plan is not raised by a later delivery: make a second program, or withdraw the list before the first release.

Seed comes first: it is the first item to plan and the kind that Give opens with.

## Rules

| Rule | Where it is enforced |
|---|---|
| Each approved item has its own count. Receiving Urea does not use up Complete, seed or pesticide. | `aid_allocations`, one row per farmer, program, cycle and item (unique) |
| Nobody can receive more than approved, even the Central Admin. | Database check `aid_never_over`, and `aid_release` |
| A release can only be saved through `aid_release`. Writing straight to the ledger is refused. | Row security on `registry_distribution` |
| The same item from another program in the same cycle is blocked unless the MAO approval is written in the program. | `aid_stops` |
| A new brand or batch of the same thing is not a new share. | `aid_products.generic` |
| Not yet served farmers come first. A partly served farmer waits until all of them can be covered. | `aid_queue` |
| Available = in the office − expired, recalled, unverified or in quarantine − reserved by name. | `aid_usable`, `aid_reserved` |
| Pesticide needs a verified FPA registration, a valid expiry, a field assessment and the approval of the Central Admin. | `aid_batch_ok`, `aid_assess`, `aid_decide_assessment` |
| A wrong release is reversed, not erased. | `aid_reverse` |
| A farmer whose registration was rejected gets nothing until the office opens it again. | `aid_stops`, trigger `stop_rejected` |
| Blocked claims, reservations, corrections and approvals are kept and cannot be edited. | `aid_log` |

There are **no built-in rates**. The office types the approved rate and the approval number before a program can be opened.

Order of giving: not yet served, partly served, a change written by the MAO, planting day (only when the MAO turns it on), oldest request, longest without this kind of help, smaller farm, record number.

## Tables

```mermaid
erDiagram
  aid_cycles ||--o{ aid_programs : "season and round"
  aid_programs ||--|{ aid_items : gives
  aid_programs ||--o{ aid_allocations : has
  aid_items ||--o{ aid_allocations : "approved amount"
  farmers ||--o{ aid_allocations : receives
  aid_items ||--o{ aid_assessments : "pesticide only"
  farmers ||--o{ aid_assessments : "field visit"
  aid_allocations ||--o{ aid_reservations : "stock by name"
  aid_allocations ||--o{ registry_distribution : "signed releases"
  aid_products ||--o{ aid_batches : "comes in"
  aid_batches ||--o{ aid_moves : "every change"
  registry_distribution ||--o{ aid_moves : "takes from batch"
  aid_allocations ||--o{ aid_log : "what happened"
```

`registry_distribution` (the signed ledger) and `registry_stock` (the balance) are the same tables as before. Four columns were added to the ledger. No older row is changed.

## Giving

```mermaid
flowchart TD
  A[Choose the program and the farmer] --> B{On the approved list?}
  B -- no --> X[Not shown. The office must approve first]
  B -- yes --> C{Complete amount already received?}
  C -- yes --> D[CLAIM BLOCKED, saved in the log]
  C -- no --> E{Verified and allowed?}
  E -- no --> F[Pending Verification or Ineligible, with the reason]
  E -- yes --> G{Stock for this farmer?}
  G -- no --> H[WAITING FOR STOCK, amount and place kept]
  G -- yes --> I[Sign, type the receipt number, save]
  I --> J[Stock, batch, claim and log change together]
```

## New stock

```mermaid
flowchart LR
  A[Delivery saved] --> B{Pesticide?}
  B -- yes --> C[Pending until the FPA details are checked] --> D
  B -- no --> D[Available]
  D --> E[Next farmers in order] --> F[Central Admin reserves, with a last day] --> G{Claimed in time?}
  G -- yes --> H[Released]
  G -- no --> I[Stock is freed, farmer stays on the list]
```

## Turning it on

Nothing below has been run on the live database. Each step needs the approval of the owner.

1. Download a backup in Supabase and in the system (Settings, Backup).
2. Run the earlier `SUPABASE_UPDATE.sql`. The new file stops by itself, changing nothing, if this was skipped.
3. Try `supabase/migrations/20261228000100_agricultural_assistance.sql` on a staging project first. Save two releases for the same farmer at the same moment from two browsers: one must be refused.
4. Run the same file on the live project, then `20261229000100_registration_details.sql` (sex, email, rejection, documents, water depth), then publish the website. The order is safe either way: until the file is run, the website keeps the older screens.
5. In Programs, open each older program marked “Add the approved items first”, type its approved items and rates, then choose the farmers. Until then nothing can be given from it.
6. In Stock, compare each OPENING batch with the actual count and check the FPA details of every pesticide.

To go back, run `docs/ASSISTANCE_ROLLBACK.sql`. It turns the module off and deletes no record.

## Older records

- Each stock balance became one batch named OPENING. The earliest expiry of the older deliveries is used.
- Older programs were copied and listed under History, Blocked claims and changes, To reconcile.
- When a list is approved, what a farmer already received from that program is counted when it can be matched. An unclear one is put under Check first, where the office settles it from the signed papers.

## Checks

| Command | What it covers |
|---|---|
| `node scripts/assistance-sql-check.mjs` | Migration run twice, all rules, roles, reversal, 2,500 farmers, going back and forward |
| `node scripts/assistance-check.mjs` | The real screens on those rules, for the admin and a technician. `WIDTH=390` for a phone |
| `node scripts/verify.mjs --browser` | Everything, with the older checks |

Not covered: two releases at the very same moment (the rows are locked, but the test database has one connection), the live database, printing on paper, and text messages. The system sends notices inside the website only.
