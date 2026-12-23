# Rice Registry follow-up plan

Proposed work only. Validate each phase with synthetic records in staging before release.

## 1. Seed release integrity
- MAO defines eligibility per program, season, beneficiary and allowable parcel allocation. Review similar names and owner/tenant overlaps manually. Preserve legitimate multiple parcels.
- Enforce the approved allocation in one database transaction with a unique claim key and retry protection. Simultaneous submissions must produce one release and one inventory deduction.
- Record variety, seed quantity and unit, reason, releasing officer, recipient verification, receipt reference and time. Mark claimed only after acknowledgment. Log reversals and reasons without deleting history.

## 2. Farmer and LFT records
- Show planting and harvest history per farmer and parcel, variety, seedlings and unit, fertilizer, damage reason, yield, latest upload and officer. Restrict LFT changes to assigned barangays. Audit additions, edits, imports and corrections.
- Add season, variety and inland ecosystem filters after confirming local categories. Compare available satellite layers in registration and display image source and date when available. Keep GPS and manual correction.
- Test repeat imports, partial harvests, denied access and change history.

## 3. Weather and RiceAssistant
- Pilot a seven-day outlook by barangay with forecast source, update time, rainfall, heat and wind. Match crop stage and variety to MAO-reviewed warnings. Show stale or missing data explicitly. Record conditions before and after harvest.
- Compare varieties using comparable seasons, ecosystem, harvested area, damage and sample count. Show insufficient evidence for sparse data. Backtest predictions against later seasons before enabling them.
- RiceAssistant should explain risk factors, seed choices and harvest timing with source dates. Limit fertilizer and pest guidance to reviewed references. Require field verification for uncertain diagnoses. Test role restrictions and out-of-scope questions.

## 4. Sign-in
- Pilot Google single sign-on and authenticator enrollment separately with staff approval, recovery and revocation. Verify no new privilege on first login and test recovery before enforcement.
