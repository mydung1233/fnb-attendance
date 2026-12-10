import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import '@/src/styles/branches/branchMap.web.css';
import type { BranchMapProps } from './BranchMap.types';
import { branchMarkerHtml, branchMarkerIconOptions } from './mapMarker';
import { getGeoapifyTileProxyUrl } from '@/src/services/mapTiles.service';
import { mapTileRequestQueue } from '@/src/services/mapTileQueue';
import { theme } from '@/src/styles/theme';

const GEOAPIFY_ATTRIBUTION = '&copy; Geoapify &middot; &copy; OpenMapTiles &middot; &copy; OpenStreetMap contributors';

class QueuedGeoapifyTileLayer extends L.GridLayer {
  private readonly templateUrl: string;
  private readonly requests = new Map<HTMLImageElement, { cancel: () => void }>();

  constructor(templateUrl: string) {
    super({ maxZoom: 19, maxNativeZoom: 19, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 0, attribution: GEOAPIFY_ATTRIBUTION });
    this.templateUrl = templateUrl;
    this.on('tileunload', ({ tile }) => {
      const request = this.requests.get(tile as HTMLImageElement);
      request?.cancel();
      this.requests.delete(tile as HTMLImageElement);
    });
  }

  createTile(coords: L.Coords, done: L.DoneCallback) {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    tile.crossOrigin = 'anonymous';
    const url = this.templateUrl.replace('{z}', String(coords.z)).replace('{x}', String(coords.x)).replace('{y}', String(coords.y));
    const request = mapTileRequestQueue.request(`${this.templateUrl}|${coords.z}/${coords.x}/${coords.y}`, url);
    this.requests.set(tile, request);
    void request.promise.then((blob) => {
      if (!this.requests.has(tile)) return;
      const objectUrl = URL.createObjectURL(blob);
      tile.onload = () => { URL.revokeObjectURL(objectUrl); done(undefined, tile); };
      tile.onerror = () => { URL.revokeObjectURL(objectUrl); done(new Error('Tile image could not be decoded.'), tile); };
      tile.src = objectUrl;
    }).catch((error: unknown) => {
      if (this.requests.has(tile)) done(error instanceof Error ? error : new Error('Tile request failed.'), tile);
    });
    return tile;
  }
}

export function BranchMap({ latitude, longitude, radiusM, branchId, canCreateBranchTicket = false, branchName, locationReady = true, locationConfirmed = false, editable = false, onMarkerMoved, onLocationConfirmed }: BranchMapProps) {
  const mapElement = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const markerMovedHandler = useRef(onMarkerMoved);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [geoapifyTileUrl, setGeoapifyTileUrl] = useState<string | null>(null);
  const hasCoordinates = typeof latitude === 'number' && typeof longitude === 'number' && Number.isFinite(latitude) && Number.isFinite(longitude);
  const canConfirm = editable && hasCoordinates && locationReady && !locationConfirmed;
  const confirmReason = locationConfirmed ? 'Đã xác nhận vị trí' : !locationReady ? 'Đang đồng bộ địa chỉ từ marker…' : !hasCoordinates ? 'Chưa có tọa độ hợp lệ' : '';

  useEffect(() => {
    if (!branchId && !canCreateBranchTicket) return undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshTicket = () => {
      setLoading(true);
      setError(null);
      void getGeoapifyTileProxyUrl(branchId, canCreateBranchTicket).then((url) => {
        if (!active) return;
        if (!url) {
          setGeoapifyTileUrl(null);
          setLoading(false);
          setError('Không lấy được vé bản đồ Geoapify. Hãy thử lại.');
          return;
        }
        setGeoapifyTileUrl(url);
        timer = setTimeout(refreshTicket, 240_000);
      });
    };
    refreshTicket();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [branchId, canCreateBranchTicket, retry]);

  useEffect(() => { markerMovedHandler.current = onMarkerMoved; }, [onMarkerMoved]);

  useEffect(() => {
    if (!mapElement.current || !hasCoordinates || !geoapifyTileUrl) return undefined;
    const nextMap = L.map(mapElement.current, { zoomControl: false, scrollWheelZoom: true }).setView([latitude, longitude], 16);
    const tiles = new QueuedGeoapifyTileLayer(geoapifyTileUrl).addTo(nextMap);
    tiles.on('tileload', () => { setError(null); setLoading(false); });
    const nextMarker = L.marker([latitude, longitude], {
      draggable: editable,
      icon: L.divIcon({ ...branchMarkerIconOptions, html: branchMarkerHtml(branchName) }),
    }).addTo(nextMap);
    const nextCircle = L.circle([latitude, longitude], { radius: radiusM, color: theme.colors.action, weight: 2, fillColor: theme.colors.action, fillOpacity: 0.18 }).addTo(nextMap);
    nextMarker.bindTooltip(branchName || 'Vị trí chi nhánh', { direction: 'top', offset: [0, -42], opacity: 0.95 });
    nextMarker.on('dragend', () => {
      const point = nextMarker.getLatLng();
      nextCircle.setLatLng(point);
      markerMovedHandler.current?.(point.lat, point.lng);
    });
    nextMap.on('locationfound', () => setError(null));
    nextMap.on('locationerror', () => setError('Không thể lấy vị trí hiện tại. Hãy kiểm tra quyền định vị của trình duyệt.'));
    map.current = nextMap;
    setLoading(true);
    window.setTimeout(() => nextMap.invalidateSize(), 0);
    return () => { nextMap.remove(); map.current = null; };
  }, [hasCoordinates, latitude, longitude, radiusM, editable, branchName, geoapifyTileUrl]);

  const locate = () => map.current?.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true });
  const fullscreen = () => {
    const element = mapElement.current;
    if (!element) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void element.requestFullscreen?.();
  };
  const confirm = () => { if (canConfirm) onLocationConfirmed?.(); };

  if (!hasCoordinates) {
    return <div className="branch-map-card"><div className="branch-map-header"><div className="branch-map-title">Bản đồ vị trí chi nhánh</div><div className="branch-map-help">Chọn địa chỉ Geoapify để hiển thị bản đồ.</div></div><div className="branch-map-empty">Chưa có tọa độ đã xác nhận.</div></div>;
  }

  return (
    <div className="branch-map-card">
      <div className="branch-map-header">
        <div className="branch-map-title">Bản đồ vị trí chi nhánh</div>
        <div className="branch-map-help">{editable ? 'Kéo marker để điều chỉnh vị trí, sau đó xác nhận.' : 'Marker và vòng tròn hiển thị vị trí và bán kính chấm công.'}</div>
      </div>
      <div className="branch-map-wrap">
        <div ref={mapElement} className="branch-map-canvas" />
        <div className="branch-map-controls">
          <button type="button" aria-label="Phóng to" className="branch-map-control" onClick={() => map.current?.zoomIn()}>+</button>
          <button type="button" aria-label="Thu nhỏ" className="branch-map-control" onClick={() => map.current?.zoomOut()}>−</button>
          <button type="button" aria-label="Lấy vị trí hiện tại" className="branch-map-control" onClick={locate}>⌖</button>
          <button type="button" aria-label="Toàn màn hình" className="branch-map-control" onClick={fullscreen}>⛶</button>
        </div>
        {loading && <div className="branch-map-overlay"><div className="branch-map-skeleton" /><div className="branch-map-overlay-text">Đang tải bản đồ…</div></div>}
        {error && <div className="branch-map-overlay"><div className="branch-map-error">{error}</div><button type="button" className="branch-map-retry" onClick={() => setRetry((current) => current + 1)}>Thử lại</button></div>}
      </div>
      <div className="branch-map-meta">
        <span className="branch-map-radius">Bán kính chấm công: {Math.round(radiusM)} m</span>
        {editable && <div className="branch-map-confirm-wrap"><button type="button" className="branch-map-confirm" disabled={!canConfirm} onClick={confirm}>{locationConfirmed ? 'Đã xác nhận vị trí' : 'Xác nhận vị trí'}</button>{confirmReason && <span className="branch-map-confirm-hint">{confirmReason}</span>}</div>}
      </div>
      <div className="branch-map-attribution">Bản đồ © Geoapify · © OpenMapTiles · © OpenStreetMap contributors · Leaflet</div>
    </div>
  );
}
