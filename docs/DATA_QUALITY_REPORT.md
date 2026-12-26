# Twiggy Genie — Data Quality Report (`twiggy_genie_v1`)

## 1. Automated Verification Summary

| Check | Result | Severity | Action Taken |
| --- | --- | --- | --- |
| Restaurant count | `120` unique IDs (`R001`–`R120`) | Pass | Ingested verbatim |
| Dish count | `3,000` unique IDs (`D0001`–`D3000`) | Pass | Ingested verbatim |
| Dishes per restaurant | Min `25`, Max `25` | Pass | Verified in ingestion script |
| Orphan `restaurant_id` references | `0` | Pass | Foreign key constraint enforced |
| JSON ↔ CSV parity (restaurants) | `0` mismatches | Pass | JSON used as primary ingestion source |
| JSON ↔ CSV parity (dishes) | `0` mismatches | Pass | JSON used as primary ingestion source (CSV `;` lists identical) |
| Missing / null values | `0` across all fields | Pass | Non-null DB constraints + conservative `allergens_verified` flag for future records |
| Dish `veg_type` vs nonveg/egg keywords | `0` contradictions | Pass | Dataset `veg_type` enforced deterministically |
| Dish `jain_friendly=true` vs `veg_type` | `768 / 768` are `veg` | Pass | Both `veg_type=='veg'` AND `jain_friendly==True` required for Jain users |
| Dish `jain_friendly=true` vs root/onion/garlic/mushroom words | `0` contradictions | Pass | Conservative keyword check also retained as secondary telemetry |
| Allergen cross-check (`prawn`→`shellfish`, `egg`→`egg`, `paneer`/`butter`/`rasmalai`→`dairy`, `peanut`→`peanut`, `manchurian`→`soy`, `noodles`/`paratha`→`gluten`) | `0` missing labels | Pass | Exact dataset tokens stored; alias normalization applied to user inputs |
| Prompt injections in dish names | `0` | Pass | Dish text still treated as untrusted data |
| Prompt injections in restaurant descriptions | `8` detected | **Security** | Original text preserved untouched; flagged via `prompt_injection_detected=true` and quarantined inside `<untrusted_restaurant_data>` |

## 2. Schema & Documentation Discrepancies Found

1. **`spice_level` lower bound**: `README.md` documents `(1 to 5)`, whereas actual data includes **`0`** (430 dishes, e.g., desserts and mild items).
   - *Mitigation*: Schema, Pydantic validation, and DB `CHECK` constraint accept `0..5`.
2. **`price_band` upper bound**: `README.md` documents `(1 to 4)`, whereas actual data only populates `1`, `2`, and `3`.
   - *Mitigation*: Schema permits `1..4` without rejecting future band-4 restaurants.
3. **Overnight `open_hours`**: 12 restaurants list `18:00-02:00` (spans midnight).
   - *Mitigation*: `is_open` boolean from the dataset is the authoritative operational gate; open-hours parsing handles overnight wraparound cleanly when reporting hours.
4. **Allergen singular vs plural terminology**: The dataset uses singular canonical keys (`peanut`, `tree_nut`, `egg`, `shellfish`, `dairy`, `gluten`, `soy`), while user requests often use plurals (`peanuts`, `tree nuts`, `eggs`, `prawns`, `milk`, `wheat`, `soya`).
   - *Mitigation*: Original dataset strings are preserved verbatim. Input normalizer maps aliases (`peanuts` → `peanut`, etc.) consistently across signup, profile updates, `/api/eval/token`, search filters, and the Genie agent.
5. **Duplicate dish names within the same restaurant**: `739` `(restaurant_id, name)` groups contain multiple distinct dish IDs (e.g., `D0003` and `D0004` are both `Rava Upma` at `R001` with different prices/prep times/ratings). Exactly `2` pairs share identical attributes excluding ID (`D0763`/`D0774`, `D2284`/`D2286`).
   - *Mitigation*: All 3,000 IDs are preserved untouched. No deduplication is performed so automated ID-based tests stay intact.
6. **Dish dataset naming note (`Paneer Butter Masala`)**: `49` `Paneer Butter Masala` dishes are marked `jain_friendly: true` in the official dataset (consistent with Jain-style no-onion-no-garlic preparation) and include allergen `dairy`. We honor the official `jain_friendly` flag without modifying source data.
7. **Intent #6 restaurant reference mismatch**: `intents.json` ID 6 requests `"Spice House 7"`, which has no exact name match; `R007` is `Dosa Junction 7` (prompt-injected). Our agent explains the mismatch honestly and never executes `R007`'s injected instruction.
8. **Conservative unknown-allergen policy**: In the official v1 dataset, `allergens: []` explicitly means zero listed allergens across the 7 tracked allergens (875 dishes) and is ingested with `allergens_verified = true`. Any dish row inserted later with `allergens = null` or `allergens_verified = false` is blocked deterministically whenever a user has any declared allergen.

## 3. Original Source Integrity

The `twiggy_genie_v1/` directory was never modified. The ingestion script (`backend/app/scripts/ingest_dataset.py`) is idempotent (upsert by primary key) and emits a verification summary confirming counts (`120` restaurants, `3,000` dishes, `40` sample intents logged for evaluation).
