import L from 'leaflet';

export interface HeatPoint {
  lat: number;
  lng: number;
  /** how many bookings the point stands for */
  count: number;
}

/** From few bookings to many: blue, green, yellow, orange, red */
export const HEAT_STOPS: Array<[number, string]> = [[0.15, '#2B6CB0'], [0.4, '#38A169'], [0.6, '#ECC94B'], [0.8, '#ED8936'], [1, '#C53030']];

/** The same colours as a CSS gradient, for the map's key */
export const HEAT_CSS = `linear-gradient(90deg, ${HEAT_STOPS.map(([at, color]) => `${color} ${at * 100}%`).join(', ')})`;

// how far one booking area spreads its heat
const SPREAD_METRES = 400;

const palette = (): Uint8ClampedArray => {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 256;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  HEAT_STOPS.forEach(([at, color]) => gradient.addColorStop(at, color));
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1, 256);
  return context.getImageData(0, 0, 1, 256).data;
};

/**
 * A heatmap for a Leaflet map (checklist A9.7): every point spreads a soft spot as strong as its share of the busiest one, overlapping spots add up, and the total is
 * coloured from blue (little) to red (most). Drawn on a canvas over the tiles; it is redrawn when the map moves.
 */
export function heatLayer(points: HeatPoint[]): L.Layer {
  const layer = new L.Layer();
  const colors = palette();
  const top = Math.max(1, ...points.map((p) => p.count));
  let owner: L.Map | null = null;
  let canvas: HTMLCanvasElement | null = null;

  const draw = () => {
    if (!owner || !canvas) return;
    const size = owner.getSize();
    canvas.width = size.x;
    canvas.height = size.y;
    L.DomUtil.setPosition(canvas, owner.containerPointToLayerPoint([0, 0]));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context || size.x === 0 || size.y === 0) return;
    points.forEach((p) => {
      const at = owner!.latLngToContainerPoint([p.lat, p.lng]);
      const north = owner!.latLngToContainerPoint([p.lat + SPREAD_METRES / 111_320, p.lng]);
      const radius = Math.min(120, Math.max(44, Math.abs(at.y - north.y)));
      const strength = 0.55 + 0.45 * (p.count / top);
      const spot = context.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius);
      spot.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = spot;
      context.fillRect(at.x - radius, at.y - radius, radius * 2, radius * 2);
    });
    const image = context.getImageData(0, 0, size.x, size.y);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const heat = data[i + 3];
      if (heat === 0) continue;
      data[i] = colors[heat * 4];
      data[i + 1] = colors[heat * 4 + 1];
      data[i + 2] = colors[heat * 4 + 2];
      data[i + 3] = Math.min(200, heat * 1.8);
    }
    context.putImageData(image, 0, 0);
  };

  layer.onAdd = (map: L.Map) => {
    owner = map;
    canvas = L.DomUtil.create('canvas', 'leaflet-zoom-hide') as HTMLCanvasElement;
    canvas.style.position = 'absolute';
    canvas.style.pointerEvents = 'none';
    map.getPanes().overlayPane.appendChild(canvas);
    map.on('moveend zoomend resize viewreset', draw);
    draw();
    return layer;
  };
  layer.onRemove = (map: L.Map) => {
    map.off('moveend zoomend resize viewreset', draw);
    canvas?.remove();
    canvas = null;
    owner = null;
    return layer;
  };
  return layer;
}
