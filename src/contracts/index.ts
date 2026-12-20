export type Point = {
  id: string;
  name: string;
  kind: string;
  lng: number;
  lat: number;
  district: string;
};
export type Source = {
  id: string;
  title: string;
  url: string;
  license: string;
  checkedOn: string;
  validUntil: string | null;
};
export type Ride = {
  tripId: string;
  line: string;
  from: string;
  to: string;
  dep: number;
  arr: number;
  sourceId: string;
};
export type Path = {
  id: string;
  date: string;
  from: string;
  to: string;
  rides: Ride[];
  walkM: number[];
  fare: number | null;
  reservation: "none" | "required" | "unknown";
  geometryId: string | null;
};
export type Coverage = {
  date: string;
  from: string;
  to: string;
  state: "covered" | "partial" | "missing";
  note: string;
};
export type Outing = {
  id: string;
  from: string;
  to: string;
  purpose: string;
  date: string;
  arriveBy: number;
  stayMin: number;
  monthlyCount: number;
  important: boolean;
  fixedStart: boolean;
};
export type Limits = {
  speedMps: number;
  maxWalkM: number;
  maxWaitMin: number;
  maxTransfers: number;
};
export type Visit = {
  id: string;
  name: string;
  tags: string[];
  date: string;
  start: number;
  end: number;
  fixed: boolean;
  minStay: number;
  pointId: string;
  fromPoint: string;
  toStop: string;
  walkInM: number;
  walkOutM: number;
  fee: number | null;
  sourceId: string;
  booking: "none" | "required" | "unknown";
};
export type Sample = {
  personId: string;
  district: string;
  purpose: string;
  timeBand: string;
  reason: string;
  monthlyCount: number;
};
export type Bundle = {
  mode: "demo" | "verified";
  points: Point[];
  paths: Path[];
  coverage: Coverage[];
  visits: Visit[];
  sources: Source[];
  samples: Sample[];
};
export type Status =
  "ok" | "conditional" | "return_hard" | "outbound_hard" | "unknown" | "error";
export type Result = {
  outingId: string;
  status: Status;
  reason: string;
  outbound: Path | null;
  inbound: Path | null;
  leave: number | null;
  finish: number | null;
  home: number | null;
  waitMin: number | null;
  fare: number | null;
};
export type CostInput = {
  current: number;
  retained: number;
  taxiOneWay: number | null;
  taxiReturnIds: string[];
  discount: number;
};
export type Summary = {
  subtotal: number;
  missingIds: string[];
  total: number | null;
  saving: number | null;
};
export type Suggestion = {
  visit: Visit;
  leaveBy: number;
  availableMin: number;
  why: string;
};
export type Filter = {
  district?: string;
  purpose?: string;
  timeBand?: string;
  reason?: string;
};
export type Row = {
  district: string;
  people: number;
  affected: number;
  monthlyCount: number;
  unknownCount: number;
};
