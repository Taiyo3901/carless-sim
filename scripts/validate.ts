import { readFileSync, readdirSync, statSync } from "node:fs";
import { check } from "./check";
for (const file of readdirSync("public", {
  recursive: true,
  encoding: "utf8",
})) {
  if (statSync("public/" + file).size >= 25 * 1024 * 1024) throw Error(file);
}
const read = (name: string) =>
  JSON.parse(readFileSync("public/data/" + name, "utf8"));
const b = read("bundle.json");
check(b);
for (const file of ["districts.geojson", "routes.geojson"]) {
  const g = read(file);
  if (g.type !== "FeatureCollection" || !Array.isArray(g.features))
    throw Error(file);
}
console.log("Data OK:", b.mode, b.paths.length, "paths");
