export const DEFAULT_BAG_PRICE = 1150;

export function grossForBags(bags: number, price = DEFAULT_BAG_PRICE) {
  return Math.round(bags * Math.round(price * 100)) / 100;
}
