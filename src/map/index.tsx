import type { Bundle, Result } from "../contracts";
export function RouteMap(_props: { data: Bundle; result: Result }) {
  return <p>経路地図は準備中です。</p>;
}
export function DistrictDashboard({ data }: { data: Bundle }) {
  return (
    <p>自治体向け地図は準備中です。架空の外出記録 {data.samples.length} 件</p>
  );
}
