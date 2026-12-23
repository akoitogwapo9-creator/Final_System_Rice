type Claim = { id: string; programId: string; parcelTag: string; claimed: boolean };

/** Finds the farmer's claim across all linked parcels, preferring one that is already claimed. */
export function claimForFarmer<T extends Claim>(claims: T[], programId: string, tags: Set<string>): T | undefined {
  const own = claims.filter((claim) => claim.programId === programId && tags.has(claim.parcelTag));
  return own.find((claim) => claim.claimed) || own[0];
}

/** Keeps a single claim per farmer and program. Returns the ids it replaced so their history can be removed. */
export function mergeFarmerClaim<T extends Claim>(claims: T[], record: T, tags: Set<string>) {
  const replaced = claims.filter((claim) => claim.programId === record.programId &&
    (claim.id === record.id || tags.has(claim.parcelTag)));
  const first = claims.indexOf(replaced[0]);
  const next = claims.flatMap((claim, index) => index === first ? [record] : replaced.includes(claim) ? [] : [claim]);
  return {
    claims: replaced.length ? next : [record, ...claims],
    removed: replaced.map((claim) => claim.id).filter((id) => id !== record.id)
  };
}
