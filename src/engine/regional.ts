import type { Result } from "../contracts";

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

// Stop-to-venue duration is a user assumption, not an OSM measurement.
export function kajo(r: Result, transferMinutes: number, interest: string) {
  if (
    !r.inbound ||
    r.inbound.from !== "山形駅西口" ||
    r.finish === null ||
    !Number.isFinite(transferMinutes) ||
    transferMinutes < 1
  )
    return [];
  const date = r.inbound.date;
  const end = r.inbound.rides[0].dep - 15 - transferMinutes;
  const start = r.finish + transferMinutes;
  return [
    {
      id: "lights",
      title: "24階から冬のイルミネーションを眺める",
      tag: "季節",
      opens: 960,
      enabled: date >= "2026-11-22" && date <= "2027-02-14",
    },
    {
      id: "lobby",
      title: "展望ロビーから、いつもの町を見渡す",
      tag: "景色",
      opens: 420,
      enabled: true,
    },
  ]
    .filter((x) => x.enabled && (!interest || x.tag === interest))
    .map((x) => ({
      ...x,
      start: Math.max(start, x.opens),
      end: Math.min(end, 1380),
    }))
    .filter((x) => x.end - x.start >= 10);
}
