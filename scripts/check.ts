import Ajv from "ajv";
import schema from "../src/contracts/bundle.schema.json";
import type { Bundle } from "../src/contracts";
const validate = new Ajv().compile<Bundle>(schema);
export function check(b: unknown) {
  if (!validate(b)) throw Error(JSON.stringify(validate.errors));
  const point = new Set(b.points.map((p) => p.id));
  const source = new Set(b.sources.map((s) => s.id));
  if (!point.size || !b.paths.length) throw Error("empty");
  for (const rows of [b.points, b.paths, b.sources, b.visits]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      throw Error("duplicate ID");
  }
  for (const p of b.points)
    if (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) throw Error(p.id);
  for (const r of [...b.paths, ...b.coverage, ...b.visits]) {
    if (new Date(r.date).toISOString().slice(0, 10) !== r.date)
      throw Error(r.date);
  }
  for (const p of [...b.paths, ...b.coverage])
    if (!point.has(p.from) || !point.has(p.to)) throw Error("point");
  for (const p of b.paths) {
    if (
      ![1, 2].includes(p.rides.length) ||
      p.walkM.length !== p.rides.length + 1 ||
      p.walkM.some((m) => m < 0) ||
      (p.fare ?? 0) < 0
    )
      throw Error(p.id);
    for (const [i, r] of p.rides.entries()) {
      if (
        !source.has(r.sourceId) ||
        !point.has(r.from) ||
        !point.has(r.to) ||
        r.dep < 0 ||
        r.dep > r.arr ||
        (i > 0 && r.dep < p.rides[i - 1].arr)
      )
        throw Error(p.id);
    }
  }
  for (const v of b.visits)
    if (
      !source.has(v.sourceId) ||
      ![v.pointId, v.fromPoint, v.toStop].every((id) => point.has(id)) ||
      v.end <= v.start
    )
      throw Error(v.id);
}
