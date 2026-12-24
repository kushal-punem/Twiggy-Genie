/** Orders above this many rupees need a second confirmation. Exactly this much does not. */
export const HIGH_VALUE_LIMIT = 2000;

export type OrderLimits = { highValue: boolean; overBudget: boolean };

export function orderTotal(items: readonly { price: number; quantity: number }[]) {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function checkLimits(total: number, budget: number | null): OrderLimits {
  return {
    highValue: total > HIGH_VALUE_LIMIT,
    overBudget: budget !== null && total > budget,
  };
}

export function formatRupees(amount: number) {
  return `₹${amount.toLocaleString("en-IN")}`;
}

/** The one question to ask before going over a limit, or null when no limit is passed. */
export function limitQuestion(total: number, budget: number | null): string | null {
  const amount = formatRupees(total);
  const limit = formatRupees(HIGH_VALUE_LIMIT);
  const { highValue } = checkLimits(total, budget);

  if (budget !== null && total > budget) {
    const over = `${formatRupees(total - budget)} over your ${formatRupees(budget)} budget`;
    return highValue
      ? `This order is ${amount}. That is above ${limit} and ${over}. Do you want to go ahead anyway?`
      : `This order is ${amount}, which is ${over}. Do you want to go over your budget for this order?`;
  }
  return highValue
    ? `This is a large order: ${amount}, above ${limit}. Do you want to go ahead?`
    : null;
}
