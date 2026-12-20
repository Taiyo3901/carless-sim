import type {
  Bundle,
  Outing,
  Limits,
  Result,
  CostInput,
  Summary,
  Suggestion,
  Sample,
  Filter,
  Row,
} from "../contracts";

// engine担当が各関数を置換する。未実装時に空の検索結果を返さない。
function pending(): never {
  throw new Error("判定エンジン未接続");
}
export function simulate(
  _data: Bundle,
  _outing: Outing,
  _limits: Limits,
  _extraMin = 0,
): Result {
  return pending();
}
export function estimate(
  _outings: Outing[],
  _results: Result[],
  _input: CostInput,
): Summary {
  return pending();
}
export function recommend(
  _data: Bundle,
  _outing: Outing,
  _result: Result,
  _limits: Limits,
  _tags: string[],
  _budget: number,
): Suggestion[] {
  return pending();
}
export function aggregate(_samples: Sample[], _filter: Filter): Row[] {
  return pending();
}
