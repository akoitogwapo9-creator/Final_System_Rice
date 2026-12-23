# Farmer services and distribution

The public home page shows aggregate active farmer groups, parcels, hectares and the last update to an active farm. No beneficiary list is published. Barangay forecasts use public reference coordinates. The planting calculator runs locally.

## Issuing seeds or fertilizer

1. MAO sets up an active program per allocation round and records a municipal restock. Check target barangay, season and category. A request records demand only.
2. Choose a program and review prior assistance. Linked parcels count as one farmer. Review identical GPS points and owner or tenant relationships with the field officer. Coordinates alone cannot establish tenancy.
3. In Stock, requests & releases select Release inputs, farmer, parcel, program, stock and quantity. Equal allocation capacity is illustrative. Compare need, timing, crop losses and prior assistance under the approved rules. Explain the selection and cite the office authorization.
4. Confirm actual receipt against a signed document and record its number and recipient online. The officer attests to verification. The application does not authenticate the signature. Print the receipt from the log. If connection fails, check the log before retrying.
5. One release per linked farmer, program and input category. A separate authorized round needs a separate program. A legacy claim blocks a new release under the same program. Historical imports are not stock transactions. Review any unsynced pre-upgrade releases manually. Do not backdate a second transaction.

## Access and estimates

Use Rice Farm Records → parcel → Log Harvest to record field observations. Admins can review activity under User Accounts. The experimental seed model fits variety effects with shrinkage to the mean and holds out each grower. It needs multiple growers, varieties and matching conditions. It is not validated for future seasons. Weather flags are planning prompts, not official alerts.

Google sign-in appears only when Supabase reports Google enabled. Configure approved OAuth credentials and allowed redirects first. Only linked active staff may enter. Authenticator enrollment stays off by default. Before enabling VITE_STAFF_MFA, test AAL2 enforcement on all private policies, APIs and account recovery in staging. A client challenge alone cannot enforce server-side MFA.
