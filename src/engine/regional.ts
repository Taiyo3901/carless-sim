// Same-day preview for an already registered Maebashi resident.
// Counts are per registered passenger. Payment is for the group.
export function maitaku(input: {
  fare: number;
  people: number;
  paper: boolean;
  usedYear: number;
  usedToday: number;
  tickets: number;
  boarding: number;
  rides: number;
}) {
  const { fare, people, paper, usedYear, usedToday, tickets, boarding, rides } =
    input;
  const annual = paper ? 40 : 70;
  if (
    ![fare, people, usedYear, usedToday, tickets, boarding, rides].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    fare > 100000 ||
    people < 1 ||
    people > 4 ||
    tickets < 1 ||
    tickets > 2 ||
    usedYear > annual ||
    usedToday > 4 ||
    usedToday > usedYear ||
    rides < 1 ||
    rides > 31 ||
    boarding >= 1440
  )
    return null;
  const inHours = boarding >= 420 && boarding <= 1140;
  let remaining = annual - usedYear,
    subsidy = 0;
  for (let day = 0; day < rides; day++) {
    const available = inHours
      ? Math.min(tickets, remaining, day === 0 ? 4 - usedToday : 4)
      : 0;
    remaining -= available;
    subsidy +=
      people === 1
        ? Math.min(Math.floor(fare / 2), available * 1000)
        : Math.min(fare, people * 500 * available);
  }
  return {
    inHours,
    annual,
    remaining,
    used: annual - usedYear - remaining,
    subsidy,
    total: fare * rides - subsidy,
    original: fare * rides,
  };
}
