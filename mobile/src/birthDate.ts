export const minimumAgeMonths = 10 * 12;

export function birthDateBounds(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(value) || value.startsWith("0000")) {
    throw new Error("Enter a birth date as YYYY-MM or YYYY-MM-DD.");
  }
  const month = value.slice(0, 7);
  const first = value.length === 7 ? `${month}-01` : value;
  const parsed = new Date(`${first}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== first) {
    throw new Error("Enter a valid birth date.");
  }
  if (value.length === 10) return { earliest: first, latest: first };
  parsed.setUTCMonth(parsed.getUTCMonth() + 1, 0);
  return { earliest: first, latest: parsed.toISOString().slice(0, 10) };
}

export function ageMonthsFor(dob: string, today: string): number {
  const { latest } = birthDateBounds(dob);
  if (latest > today) throw new Error("Enter a birth date on or before today.");
  return (Number(today.slice(0, 4)) - Number(latest.slice(0, 4))) * 12 +
    Number(today.slice(5, 7)) - Number(latest.slice(5, 7)) - Number(today.slice(8) < latest.slice(8));
}

export function requireEligibleBirthDate(dob: string, today: string) {
  const months = ageMonthsFor(dob, today);
  if (months < minimumAgeMonths) throw new Error("Bearing is available from age 10. If you’re 10 and only entered a month, add your birth day.");
  return months;
}
