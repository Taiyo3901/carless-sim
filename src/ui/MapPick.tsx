import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MapLibreMap, GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Env, MapPoint } from "./model";

// OpenStreetMap の地図の上でピンを打ち、近くの収録済みの地点を選ぶ。
// 通信するのは OpenStreetMap のタイルサーバー（地図の画像）だけ。
// ピンの位置や入力内容は送らない。距離は直線で、徒歩の距離は選んだあとの判定で確認する。

const TILE = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const NEAR_M = 500;

type Pin = { lng: number; lat: number };

function meters(a: Pin, b: Pin): number {
  const k = Math.PI / 180;
  const dy = (b.lat - a.lat) * 111_320;
  const dx = (b.lng - a.lng) * 111_320 * Math.cos(((a.lat + b.lat) / 2) * k);
  return Math.hypot(dx, dy);
}

// 通信せずに描く目印の画像（■ と ▼）
function icon(draw: (c: CanvasRenderingContext2D) => void, size: number) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d")!;
  draw(c);
  return c.getImageData(0, 0, size, size);
}

function features(pts: MapPoint[], group: "stop" | "fac") {
  return {
    type: "FeatureCollection" as const,
    features: pts
      .filter((p) => (p.group === "バス停") === (group === "stop"))
      .map((p) => ({
        type: "Feature" as const,
        properties: { id: p.id },
        geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      })),
  };
}

export function MapPick(props: {
  env: Env;
  value: string;
  onPick: (id: string) => void;
  onPoint?: (lat: number, lng: number, name: string) => void;
  onClose: () => void;
}) {
  const pts = props.env.points;
  const box = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [pin, setPin] = useState<Pin | null>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState("");
  const start = useMemo(() => {
    const cur = pts.find((p) => p.id === props.value);
    return cur ?? pts.find((p) => p.name.includes("山形駅")) ?? pts[0];
  }, [pts, props.value]);

  // 開いたときに、地図が画面に入る位置へ移動する
  useEffect(() => {
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  useEffect(() => {
    let dead = false;
    let m: MapLibreMap | null = null;
    void import("maplibre-gl")
      .then((ml) => {
        if (dead || !holder.current || !start) return;
        ml.setWorkerUrl(workerUrl);
        const lngs = pts.map((p) => p.lng);
        const lats = pts.map((p) => p.lat);
        const pad = 0.03;
        m = new ml.Map({
          container: holder.current,
          center: [start.lng, start.lat],
          zoom: 15,
          minZoom: 11,
          maxZoom: 18,
          maxBounds: [
            [Math.min(...lngs) - pad, Math.min(...lats) - pad],
            [Math.max(...lngs) + pad, Math.max(...lats) + pad],
          ],
          attributionControl: { compact: false },
          style: {
            version: 8,
            sources: {
              osm: {
                type: "raster",
                tiles: [TILE],
                tileSize: 256,
                maxzoom: 19,
                attribution:
                  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
              },
              stop: { type: "geojson", data: features(pts, "stop") },
              fac: { type: "geojson", data: features(pts, "fac") },
              pin: {
                type: "geojson",
                data: { type: "FeatureCollection", features: [] },
              },
            },
            layers: [
              { id: "osm", type: "raster", source: "osm" },
              {
                id: "stop",
                type: "circle",
                source: "stop",
                paint: {
                  "circle-radius": 5,
                  "circle-color": "#12263f",
                  "circle-stroke-color": "#ffffff",
                  "circle-stroke-width": 1.5,
                },
              },
              {
                id: "fac",
                type: "symbol",
                source: "fac",
                layout: { "icon-image": "sq", "icon-allow-overlap": true },
              },
              {
                id: "pin",
                type: "symbol",
                source: "pin",
                layout: {
                  "icon-image": "pin",
                  "icon-anchor": "bottom",
                  "icon-allow-overlap": true,
                },
              },
            ],
          },
        });
        m.on("load", () => {
          if (!m) return;
          m.addImage(
            "sq",
            icon((c) => {
              c.fillStyle = "#ffffff";
              c.fillRect(0, 0, 18, 18);
              c.fillStyle = "#0a4aa0";
              c.fillRect(3, 3, 12, 12);
            }, 18),
          );
          m.addImage(
            "pin",
            icon((c) => {
              c.fillStyle = "#8f160f";
              c.strokeStyle = "#ffffff";
              c.lineWidth = 3;
              c.beginPath();
              c.moveTo(16, 38);
              c.lineTo(3, 12);
              c.arc(16, 12, 14, Math.PI, 0);
              c.closePath();
              c.stroke();
              c.fill();
              c.fillStyle = "#ffffff";
              c.beginPath();
              c.arc(16, 12, 4, 0, Math.PI * 2);
              c.fill();
            }, 40),
          );
        });
        m.on("click", (e) => setPin({ lng: e.lngLat.lng, lat: e.lngLat.lat }));
        m.on("error", () => setFailed(true));
        map.current = m;
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      map.current = null;
      m?.remove();
    };
    // 地図は開いたときに1度だけ作る
  }, []);

  // ピンの位置を地図へ反映
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const put = () => {
      const src = m.getSource("pin") as GeoJSONSource | undefined;
      src?.setData({
        type: "FeatureCollection",
        features: pin
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: { type: "Point", coordinates: [pin.lng, pin.lat] },
              },
            ]
          : [],
      });
    };
    if (m.isStyleLoaded()) put();
    else m.once("load", put);
  }, [pin]);

  const near = useMemo(() => {
    if (!pin) return [];
    return pts
      .map((p) => ({ p, d: meters(pin, p) }))
      .filter((a) => a.d <= NEAR_M)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
  }, [pts, pin]);

  return (
    <div
      ref={box}
      className="mappick"
      role="group"
      aria-label="地図でピンを打って選ぶ"
    >
      <p className="note">
        地図を押すとピンを打てます。近くの地点から選んでください。
        距離は直線で、徒歩の距離は選んだあとの判定で確認します。
      </p>
      <div
        ref={holder}
        className="mapcanvas"
        role="application"
        aria-label="OpenStreetMap の地図"
      />
      {failed && (
        <p className="note" role="alert">
          地図の画像を取得できませんでした。通信を確認してください。
          名前の検索でも選べます。
        </p>
      )}
      <p className="legend">
        <span aria-hidden="true">●</span> バス停
        <span aria-hidden="true">■</span> 施設
        <span aria-hidden="true">▼</span> ピン
      </p>
      <p className="note">
        地図の画像は OpenStreetMap のサーバーから取得します。
        表示している範囲の位置は送られますが、入力内容は送られません。
      </p>
      {pin && props.onPoint && (
        <label className="pinname">
          地点の名前（任意）
          <input
            type="text"
            maxLength={30}
            autoComplete="off"
            placeholder="例：自宅、友人宅"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      )}
      {pin && props.onPoint && (
        <button
          type="button"
          className="usepin"
          onClick={() => {
            props.onPoint!(pin.lat, pin.lng, title.trim());
            props.onClose();
          }}
        >
          <span className="place-name">ピンの位置で計算する</span>
        </button>
      )}
      {pin && (
        <div role="status">
          {near.length ? (
            <ul className="near">
              {near.map(({ p, d }) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      props.onPick(p.id);
                      props.onClose();
                    }}
                  >
                    <span className="place-name">{p.name}</span>
                    <span className="place-note">
                      {p.group}・直線{Math.round(d)}m
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">
              ピンの近く（{NEAR_M}m以内）に収録済みの地点がありません。
            </p>
          )}
        </div>
      )}
      <button type="button" className="quiet" onClick={props.onClose}>
        地図を閉じる
      </button>
    </div>
  );
}
