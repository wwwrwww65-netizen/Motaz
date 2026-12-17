import React, { useMemo, useState } from 'react';
import {
  Ship,
  Truck,
  Plane,
  Globe,
  Crosshair,
  MapPin,
  ArrowUpRight,
  Package,
  Calendar,
  Navigation,
  Factory as FactoryIcon,
} from 'lucide-react';
import type { ShipmentRecord } from '../../types/erp';
import { formatMoney } from '../../services/erpService';
import { StatusLabel } from '../ui/DesignSystem';

interface ShippingCorridorMapProps {
  shipments: ShipmentRecord[];
  factoryName: string;
  currency: string;
  isRtl: boolean;
  onOpenShipments: () => void;
}

type LatLng = [number, number]; // [lat, lng]

// Geographically accurate regional & continental outlines in real [lat, lng] coordinates.
// Projected through the exact same function as ports & routes for 100% geometric alignment.
const LANDMASS_POLYGONS: { id: string; highlight?: boolean; points: LatLng[] }[] = [
  // Arabian Peninsula (Saudi Arabia, Yemen, Oman, UAE, Qatar, Kuwait, Jordan, Iraq)
  {
    id: 'arabian_peninsula',
    highlight: true,
    points: [
      [31.8, 34.8], [33.2, 36.4], [34.2, 40.9], [36.8, 42.4], [35.5, 45.2],
      [30.1, 48.0], [29.1, 48.2], [26.8, 49.9], [25.2, 51.5], [24.2, 52.8],
      [25.3, 55.3], [26.2, 56.3], [23.6, 58.6], [22.5, 59.8], [20.2, 58.7],
      [18.0, 56.4], [17.0, 54.1], [16.5, 52.8], [15.5, 51.8], [14.5, 49.1],
      [13.8, 47.4], [12.8, 45.0], [12.65, 43.45], [13.3, 43.25], [14.8, 42.95],
      [16.4, 42.7], [17.5, 42.1], [19.8, 40.7], [21.5, 39.15], [24.0, 38.0],
      [26.5, 36.2], [28.1, 34.6], [29.5, 35.0], [31.2, 34.3],
    ],
  },
  // Yemen Territory Subtle Accent Overlay (for clear home-market visual framing)
  {
    id: 'yemen_highlight',
    points: [
      [16.4, 42.75], [17.4, 43.4], [17.1, 44.8], [16.95, 47.1], [18.9, 52.0],
      [16.5, 52.8], [15.5, 51.8], [14.5, 49.1], [13.8, 47.4], [12.8, 45.0],
      [12.65, 43.45], [13.3, 43.25], [14.8, 42.95],
    ],
  },
  // Northeast & East Africa + Sahara (Egypt, Sudan, Eritrea, Djibouti, Somalia, Ethiopia, Kenya, Libya)
  {
    id: 'africa',
    points: [
      [31.5, 25.0], [31.2, 29.9], [31.3, 32.3], [29.9, 32.6], [27.9, 33.8],
      [25.0, 34.9], [22.0, 36.9], [19.6, 37.3], [15.6, 39.5], [13.0, 42.8],
      [11.6, 43.2], [10.4, 45.0], [11.3, 48.9], [11.9, 51.3], [9.0, 50.6],
      [5.0, 48.2], [2.0, 45.3], [-1.5, 41.5], [-6.8, 39.3], [-15.0, 40.6],
      [-26.0, 32.8], [-34.0, 20.0], [-18.0, 11.8], [4.5, 9.5], [5.0, -7.5],
      [14.7, -17.4], [27.8, -13.2], [35.8, -5.8], [36.8, 10.5], [32.9, 13.2],
      [31.0, 17.5], [32.6, 21.5],
    ],
  },
  // Sinai Peninsula
  {
    id: 'sinai',
    points: [
      [31.2, 32.35], [31.2, 34.3], [29.5, 34.9], [27.8, 34.25], [29.9, 32.6],
    ],
  },
  // Turkey / Anatolia & Levant Coast
  {
    id: 'turkey_levant',
    points: [
      [41.2, 26.2], [41.1, 29.0], [41.6, 32.3], [42.0, 35.1], [41.0, 39.7],
      [41.4, 41.6], [39.9, 44.8], [37.1, 44.8], [36.8, 42.4], [36.7, 36.2],
      [35.8, 35.8], [33.9, 35.5], [31.8, 34.8], [33.2, 36.4], [36.5, 36.1],
      [36.1, 33.4], [36.9, 30.7], [36.7, 27.4], [38.4, 27.1], [40.1, 26.2],
    ],
  },
  // Cyprus
  {
    id: 'cyprus',
    points: [
      [35.2, 32.3], [35.6, 34.5], [34.7, 33.6], [34.7, 32.4],
    ],
  },
  // Iran, Pakistan, India & South Asia
  {
    id: 'iran_india',
    points: [
      [39.8, 44.9], [38.5, 48.9], [36.8, 53.9], [37.9, 58.4], [35.2, 61.2],
      [36.5, 71.0], [34.5, 77.5], [29.5, 81.0], [27.2, 88.8], [22.2, 89.2],
      [20.2, 86.7], [16.0, 81.1], [13.0, 80.3], [8.1, 77.5], [10.0, 76.2],
      [15.4, 73.8], [18.95, 72.83], [21.6, 72.6], [20.7, 70.9], [22.5, 69.0],
      [23.7, 68.2], [24.85, 67.0], [25.2, 62.3], [25.3, 60.6], [27.1, 56.3],
      [26.6, 54.0], [29.0, 50.8], [30.1, 48.0], [35.5, 45.2], [37.1, 44.8],
    ],
  },
  // Sri Lanka
  {
    id: 'sri_lanka',
    points: [
      [9.8, 80.1], [8.5, 81.3], [6.0, 80.7], [6.9, 79.8], [8.8, 79.9],
    ],
  },
  // Europe & Balkans (visible top-left in regional view and full in world view)
  {
    id: 'europe',
    points: [
      [36.1, -5.4], [38.7, -9.2], [43.5, -9.2], [43.4, -1.8], [48.5, -4.5],
      [51.0, 1.8], [54.0, 8.6], [57.7, 10.6], [54.5, 19.0], [60.0, 30.0],
      [68.0, 40.0], [66.0, 62.0], [50.0, 54.0], [46.5, 48.0], [45.0, 39.0],
      [46.5, 31.0], [42.0, 28.0], [41.0, 28.8], [40.8, 25.8], [38.0, 23.8],
      [36.5, 22.5], [40.5, 19.4], [45.5, 13.7], [40.4, 18.4], [38.0, 15.7],
      [44.4, 8.9], [43.3, 5.4], [41.4, 2.2], [36.7, -2.5],
    ],
  },
  // East & Southeast Asia (visible in World View)
  {
    id: 'east_asia',
    points: [
      [22.2, 89.2], [16.5, 96.5], [7.5, 100.5], [1.4, 103.8], [10.0, 106.5],
      [21.0, 108.0], [22.3, 114.2], [31.2, 121.8], [38.9, 121.6], [35.1, 129.0],
      [43.0, 135.0], [55.0, 137.0], [64.0, 150.0], [66.0, 62.0], [45.0, 54.0],
      [38.0, 58.4], [36.5, 71.0], [29.5, 81.0], [27.2, 88.8],
    ],
  },
  // Americas (visible in World View)
  {
    id: 'north_america',
    points: [
      [15.0, -92.0], [25.0, -109.0], [34.0, -120.0], [49.0, -125.0], [60.0, -140.0],
      [62.0, -95.0], [52.0, -56.0], [41.0, -70.0], [25.5, -80.2], [29.5, -90.0],
      [21.0, -97.5], [16.0, -88.0], [9.0, -79.5],
    ],
  },
  {
    id: 'south_america',
    points: [
      [10.5, -75.5], [10.0, -62.0], [-5.5, -35.2], [-23.0, -43.2], [-35.0, -56.0],
      [-54.0, -68.0], [-40.0, -73.5], [-18.0, -70.5], [-5.0, -81.2], [5.0, -77.5],
    ],
  },
];

// Factory Hub in Sana'a, Yemen
const FACTORY_HUB: LatLng = [15.3694, 44.191];

// Build realistic maritime / overland waypoint chain for each shipment
function buildShipmentWaypoints(shipment: ShipmentRecord): {
  completedPoints: LatLng[];
  remainingPoints: LatLng[];
  allPoints: LatLng[];
  origin: LatLng;
  current: LatLng;
  dest: LatLng;
} {
  const origin: LatLng = [shipment.originLat ?? 18.95, shipment.originLng ?? 72.83];
  const dest: LatLng = [shipment.destLat ?? 12.7855, shipment.destLng ?? 45.0187];
  const current: LatLng = [
    shipment.lastLat ?? (origin[0] + dest[0]) / 2,
    shipment.lastLng ?? (origin[1] + dest[1]) / 2,
  ];

  const isSea = shipment.shipmentType === 'sea';
  const isLand = shipment.shipmentType === 'land';

  // Detect Mediterranean/Turkey → Red Sea corridor (needs Suez Canal waypoints so route stays in water!)
  const isTurkeyToRedSea =
    isSea && origin[0] > 32 && origin[1] < 36 && dest[0] < 24 && dest[1] > 36 && dest[1] < 46;

  // Detect India / East Asia → Aden/Red Sea corridor (clean Arabian Sea curve)
  const isIndiaToAden =
    isSea && origin[1] > 60 && dest[1] >= 42 && dest[1] <= 50 && dest[0] < 20;

  // Detect Jeddah / Saudi → Al-Wadiah → Sana'a land corridor
  const isSaudiToYemenLand =
    isLand && origin[0] > 19 && origin[1] < 43 && dest[0] < 17 && dest[1] > 43;

  if (isTurkeyToRedSea) {
    const seaWaypoints: LatLng[] = [
      origin,
      [36.0, 28.0], // Aegean exit
      [31.4, 32.3], // Port Said / North Suez
      [29.8, 32.6], // Suez Canal South
      [24.5, 36.2], // Upper Red Sea
      [19.2, 39.4], // Mid Red Sea
      dest,
    ];
    const arrived = ['arrived_port', 'customs_clearance', 'cleared', 'delivered', 'completed'].includes(
      shipment.status,
    );
    return {
      completedPoints: arrived ? seaWaypoints : seaWaypoints.slice(0, 5),
      remainingPoints: arrived ? [dest] : seaWaypoints.slice(4),
      allPoints: seaWaypoints,
      origin,
      current: arrived ? dest : current,
      dest,
    };
  }

  if (isIndiaToAden) {
    const seaCompleted: LatLng[] = [
      origin,
      [18.1, 64.5], // Mid Arabian Sea
      current,
    ];
    const seaRemaining: LatLng[] = [
      current,
      [14.4, 49.8], // Gulf of Aden approach
      dest,
    ];
    return {
      completedPoints: seaCompleted,
      remainingPoints: seaRemaining,
      allPoints: [...seaCompleted, ...seaRemaining.slice(1)],
      origin,
      current,
      dest,
    };
  }

  if (isSaudiToYemenLand) {
    const landCompleted: LatLng[] = [
      origin,
      [19.4, 43.2], // Inland highway south-east
      current, // Al-Wadiah border
    ];
    const landRemaining: LatLng[] = [
      current,
      [15.85, 45.6], // Marib corridor
      dest, // Sana'a
    ];
    return {
      completedPoints: landCompleted,
      remainingPoints: landRemaining,
      allPoints: [...landCompleted, ...landRemaining.slice(1)],
      origin,
      current,
      dest,
    };
  }

  // Generic smooth curved route for any custom shipment
  const midCompleted: LatLng = [
    (origin[0] + current[0]) / 2 + (isSea ? -1.4 : 0.8),
    (origin[1] + current[1]) / 2,
  ];
  const midRemaining: LatLng = [
    (current[0] + dest[0]) / 2 + (isSea ? -1.1 : 0.6),
    (current[1] + dest[1]) / 2,
  ];
  return {
    completedPoints: [origin, midCompleted, current],
    remainingPoints: [current, midRemaining, dest],
    allPoints: [origin, midCompleted, current, midRemaining, dest],
    origin,
    current,
    dest,
  };
}

// Convert array of [x, y] points to a smooth Catmull-Rom-like quadratic SVG path
function pointsToSmoothPath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} L ${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`;
  }
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i][0] + pts[i + 1][0]) / 2;
    const midY = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

export const ShippingCorridorMap: React.FC<ShippingCorridorMapProps> = ({
  shipments,
  factoryName,
  currency,
  isRtl,
  onOpenShipments,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | 'sea' | 'land'>('all');
  const [viewScope, setViewScope] = useState<'corridor' | 'world'>('corridor');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filteredShipments = useMemo(() => {
    const active = shipments.filter((s) => s.status !== 'cancelled');
    if (modeFilter === 'all') return active;
    return active.filter((s) => s.shipmentType === modeFilter);
  }, [shipments, modeFilter]);

  const activeShipment = useMemo(() => {
    if (selectedId) {
      const found = filteredShipments.find((s) => s.id === selectedId);
      if (found) return found;
    }
    return filteredShipments[0] || null;
  }, [filteredShipments, selectedId]);

  const seaCount = useMemo(
    () => shipments.filter((s) => s.shipmentType === 'sea' && s.status !== 'cancelled').length,
    [shipments],
  );
  const landCount = useMemo(
    () => shipments.filter((s) => s.shipmentType === 'land' && s.status !== 'cancelled').length,
    [shipments],
  );

  // Dynamic viewport bounds: Regional Trade Corridor (Middle East / Red Sea / Arabian Sea / Turkey / India)
  // Auto-expands gently if any active shipment lies outside default corridor bounds.
  const bounds = useMemo(() => {
    if (viewScope === 'world') {
      return { minLng: -125, maxLng: 145, minLat: -40, maxLat: 62 };
    }
    let minLng = 24;
    let maxLng = 77;
    let minLat = 8;
    let maxLat = 43.5;

    filteredShipments.forEach((s) => {
      const lngs = [s.originLng, s.destLng, s.lastLng].filter((v): v is number => typeof v === 'number');
      const lats = [s.originLat, s.destLat, s.lastLat].filter((v): v is number => typeof v === 'number');
      lngs.forEach((lng) => {
        if (lng < minLng + 3) minLng = Math.max(-130, lng - 6);
        if (lng > maxLng - 3) maxLng = Math.min(150, lng + 6);
      });
      lats.forEach((lat) => {
        if (lat < minLat + 2) minLat = Math.max(-45, lat - 4);
        if (lat > maxLat - 2) maxLat = Math.min(64, lat + 4);
      });
    });

    return { minLng, maxLng, minLat, maxLat };
  }, [viewScope, filteredShipments]);

  const W = 820;
  const H = 400;

  const project = useMemo(() => {
    const lngSpan = Math.max(10, bounds.maxLng - bounds.minLng);
    const latSpan = Math.max(10, bounds.maxLat - bounds.minLat);
    return (lat: number, lng: number): [number, number] => {
      const x = ((lng - bounds.minLng) / lngSpan) * W;
      const y = ((bounds.maxLat - lat) / latSpan) * H;
      return [x, y];
    };
  }, [bounds]);

  const projectedLandmasses = useMemo(() => {
    return LANDMASS_POLYGONS.map((poly) => {
      const pts = poly.points
        .map(([lat, lng]) => {
          const [x, y] = project(lat, lng);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return { ...poly, svgPoints: pts };
    });
  }, [project]);

  const graticule = useMemo(() => {
    const step = viewScope === 'world' ? 30 : 10;
    const vLines: { x: number; label: string }[] = [];
    const hLines: { y: number; label: string }[] = [];
    const startLng = Math.ceil(bounds.minLng / step) * step;
    for (let lng = startLng; lng <= bounds.maxLng; lng += step) {
      const [x] = project(bounds.minLat, lng);
      vLines.push({ x, label: `${Math.abs(lng)}°${lng >= 0 ? 'E' : 'W'}` });
    }
    const startLat = Math.ceil(bounds.minLat / step) * step;
    for (let lat = startLat; lat <= bounds.maxLat; lat += step) {
      const [, y] = project(lat, bounds.minLng);
      hLines.push({ y, label: `${Math.abs(lat)}°${lat >= 0 ? 'N' : 'S'}` });
    }
    return { vLines, hLines };
  }, [bounds, project, viewScope]);

  const factoryXY = project(FACTORY_HUB[0], FACTORY_HUB[1]);

  const routeVisuals = useMemo(() => {
    return filteredShipments.map((s) => {
      const wp = buildShipmentWaypoints(s);
      const completedXY = wp.completedPoints.map(([lat, lng]) => project(lat, lng));
      const remainingXY = wp.remainingPoints.map(([lat, lng]) => project(lat, lng));
      const originXY = project(wp.origin[0], wp.origin[1]);
      const currentXY = project(wp.current[0], wp.current[1]);
      const destXY = project(wp.dest[0], wp.dest[1]);
      const isSea = s.shipmentType === 'sea';
      const isLand = s.shipmentType === 'land';
      const color = isLand ? '#F59E0B' : isSea ? '#38BDF8' : '#818CF8';
      const strokeBg = isLand ? '#B45309' : isSea ? '#0284C7' : '#4F46E5';

      return {
        shipment: s,
        completedPath: pointsToSmoothPath(completedXY),
        remainingPath: pointsToSmoothPath(remainingXY),
        originXY,
        currentXY,
        destXY,
        color,
        strokeBg,
        isSea,
        isLand,
      };
    });
  }, [filteredShipments, project]);

  const seaLabels: { nameAr: string; nameEn: string; pos: LatLng }[] = [
    { nameAr: 'البحر الأحمر', nameEn: 'Red Sea', pos: [21.0, 38.0] },
    { nameAr: 'بحر العرب', nameEn: 'Arabian Sea', pos: [14.5, 62.5] },
    { nameAr: 'خليج عدن', nameEn: 'Gulf of Aden', pos: [12.3, 48.0] },
    { nameAr: 'البحر المتوسط', nameEn: 'Mediterranean', pos: [34.2, 29.0] },
  ];

  const getModeLabel = (type: ShipmentRecord['shipmentType']) => {
    if (type === 'sea') return isRtl ? 'شحن بحري' : 'Sea Freight';
    if (type === 'land') return isRtl ? 'شحن بري' : 'Overland';
    return isRtl ? 'شحن جوي' : 'Air Freight';
  };

  return (
    <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#2563EB] shrink-0" />
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight truncate">
              {isRtl
                ? 'خريطة مسارات الشحن البري والبحري المباشرة'
                : 'Live Sea & Overland Supply Corridors'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {isRtl
              ? `${factoryName} · تتبع الموانئ البحرية والمنافذ البرية حتى المستودع`
              : `${factoryName} · Verified maritime ports & overland border checkpoints`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Filter Segmented Control */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setModeFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {isRtl ? `الكل (${shipments.length})` : `All (${shipments.length})`}
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('sea')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'sea'
                  ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Ship className="w-3.5 h-3.5" />
              {isRtl ? `بحري (${seaCount})` : `Sea (${seaCount})`}
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('land')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                modeFilter === 'land'
                  ? 'bg-white dark:bg-slate-800 text-amber-600 dark:text-amber-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              {isRtl ? `بري (${landCount})` : `Land (${landCount})`}
            </button>
          </div>

          {/* Regional vs World View Toggle */}
          <button
            type="button"
            onClick={() => setViewScope((prev) => (prev === 'corridor' ? 'world' : 'corridor'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {viewScope === 'corridor' ? (
              <>
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                {isRtl ? 'نطاق العالم' : 'World View'}
              </>
            ) : (
              <>
                <Crosshair className="w-3.5 h-3.5 text-[#2563EB]" />
                {isRtl ? 'نطاق الإقليم' : 'Regional Focus'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenShipments}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap px-1"
          >
            {isRtl ? 'إدارة الشحنات' : 'Manage'}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Cartographic Canvas + Synced Shipment Selector & Detail Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Map Viewport (8 cols on desktop) */}
        <div className="lg:col-span-8 relative bg-[#0B172A] overflow-hidden select-none">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[270px] sm:h-[340px] lg:h-[380px] block"
            role="img"
            aria-label={isRtl ? 'خريطة مسارات الشحن البري والبحري' : 'Shipping corridor map'}
          >
            <defs>
              <linearGradient id="oceanBgGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0D1F38" />
                <stop offset="55%" stopColor="#091528" />
                <stop offset="100%" stopColor="#071120" />
              </linearGradient>
              <radialGradient id="hubHalo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </radialGradient>
              <filter id="pinGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Ocean Base */}
            <rect x="0" y="0" width={W} height={H} fill="url(#oceanBgGrad)" />

            {/* Subtle Lat/Lng Graticule */}
            <g stroke="#1E3A5F" strokeOpacity="0.32" strokeWidth="0.75">
              {graticule.vLines.map((vl, idx) => (
                <line key={`v-${idx}`} x1={vl.x} y1={0} x2={vl.x} y2={H} />
              ))}
              {graticule.hLines.map((hl, idx) => (
                <line key={`h-${idx}`} x1={0} y1={hl.y} x2={W} y2={hl.y} />
              ))}
            </g>

            {/* Coordinate Axis Ticks */}
            <g fill="#475569" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              {graticule.vLines.map((vl, idx) => (
                <text key={`vt-${idx}`} x={vl.x + 3} y={H - 6}>
                  {vl.label}
                </text>
              ))}
              {graticule.hLines.map((hl, idx) => (
                <text key={`ht-${idx}`} x={6} y={hl.y - 4}>
                  {hl.label}
                </text>
              ))}
            </g>

            {/* Landmass Polygons */}
            <g>
              {projectedLandmasses.map((poly) => {
                if (poly.id === 'yemen_highlight') {
                  return (
                    <polygon
                      key={poly.id}
                      points={poly.svgPoints}
                      fill="#1B3654"
                      stroke="#38BDF8"
                      strokeOpacity="0.28"
                      strokeWidth="1"
                    />
                  );
                }
                return (
                  <polygon
                    key={poly.id}
                    points={poly.svgPoints}
                    fill={poly.highlight ? '#162A44' : '#13243B'}
                    stroke="#2B4669"
                    strokeWidth="0.9"
                    strokeLinejoin="round"
                  />
                );
              })}
            </g>

            {/* Regional Sea Labels (only in regional view so world view stays crisp) */}
            {viewScope === 'corridor' && (
              <g
                fill="#5E7FA6"
                fillOpacity="0.65"
                fontSize="10"
                fontWeight="500"
                textAnchor="middle"
                style={{ pointerEvents: 'none' }}
              >
                {seaLabels.map((sl) => {
                  const [x, y] = project(sl.pos[0], sl.pos[1]);
                  return (
                    <text key={sl.nameEn} x={x} y={y}>
                      {isRtl ? sl.nameAr : sl.nameEn}
                    </text>
                  );
                })}
              </g>
            )}

            {/* Factory Destination Hub Marker (Sana'a — Rango Foods) */}
            <g>
              <circle cx={factoryXY[0]} cy={factoryXY[1]} r="16" fill="url(#hubHalo)" />
              <circle
                cx={factoryXY[0]}
                cy={factoryXY[1]}
                r="5"
                fill="#10B981"
                stroke="#ECFDF5"
                strokeWidth="1.6"
              />
              {viewScope === 'corridor' && (
                <g transform={`translate(${factoryXY[0] - 8}, ${factoryXY[1] - 11})`}>
                  <text
                    x="0"
                    y="0"
                    textAnchor="end"
                    fill="#A7F3D0"
                    fontSize="9.5"
                    fontWeight="700"
                  >
                    {isRtl ? 'مصنع رنجو · صنعاء' : 'Rango · Sanaa'}
                  </text>
                </g>
              )}
            </g>

            {/* Draw Inactive Routes First, Active Route On Top */}
            {routeVisuals
              .slice()
              .sort((a, b) =>
                a.shipment.id === activeShipment?.id ? 1 : b.shipment.id === activeShipment?.id ? -1 : 0,
              )
              .map((rv) => {
                const isSelected = activeShipment?.id === rv.shipment.id;
                const opacity = activeShipment ? (isSelected ? 1 : 0.38) : 0.9;

                // Smart label positioning to avoid overlap near Yemen/Red Sea
                const originLabelDy = rv.originXY[1] < 48 ? 16 : -10;
                const destLabelDy = rv.destXY[1] > H - 40 ? -12 : 16;

                return (
                  <g
                    key={rv.shipment.id}
                    opacity={opacity}
                    onClick={() => setSelectedId(rv.shipment.id)}
                    className="cursor-pointer transition-opacity duration-200"
                  >
                    {/* Remaining Route (Dashed) */}
                    <path
                      d={rv.remainingPath}
                      fill="none"
                      stroke={rv.color}
                      strokeOpacity={isSelected ? 0.55 : 0.35}
                      strokeWidth={isSelected ? 2 : 1.4}
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                    />

                    {/* Completed Route (Solid Glow + Animated Flow) */}
                    <path
                      d={rv.completedPath}
                      fill="none"
                      stroke={rv.strokeBg}
                      strokeOpacity="0.45"
                      strokeWidth={isSelected ? 5 : 3}
                      strokeLinecap="round"
                    />
                    <path
                      d={rv.completedPath}
                      fill="none"
                      stroke={rv.color}
                      strokeWidth={isSelected ? 2.4 : 1.6}
                      strokeDasharray={isSelected ? '8 4' : undefined}
                      strokeLinecap="round"
                      className={isSelected ? 'animate-route-flow' : undefined}
                    />

                    {/* Origin Port / City Dot */}
                    <circle
                      cx={rv.originXY[0]}
                      cy={rv.originXY[1]}
                      r={isSelected ? 4.5 : 3.2}
                      fill="#0B172A"
                      stroke={rv.color}
                      strokeWidth="2"
                    />

                    {/* Destination Port / Checkpoint Dot */}
                    <circle
                      cx={rv.destXY[0]}
                      cy={rv.destXY[1]}
                      r={isSelected ? 4.5 : 3.2}
                      fill={rv.color}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />

                    {/* Live / Verified Current Vessel or Truck Position Marker */}
                    <g filter={isSelected ? 'url(#pinGlow)' : undefined}>
                      {isSelected && (
                        <circle
                          cx={rv.currentXY[0]}
                          cy={rv.currentXY[1]}
                          r="12"
                          fill={rv.color}
                          fillOpacity="0.2"
                        />
                      )}
                      <circle
                        cx={rv.currentXY[0]}
                        cy={rv.currentXY[1]}
                        r={isSelected ? 6.5 : 4.5}
                        fill={rv.color}
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                      />
                    </g>

                    {/* Clean Non-Overlapping Labels — Only Rendered for Selected Shipment */}
                    {isSelected && (
                      <g style={{ pointerEvents: 'none' }}>
                        {/* Origin Label */}
                        <g transform={`translate(${rv.originXY[0]}, ${rv.originXY[1] + originLabelDy})`}>
                          <text
                            textAnchor="middle"
                            fill="#E2E8F0"
                            fontSize="10"
                            fontWeight="600"
                            paintOrder="stroke"
                            stroke="#091528"
                            strokeWidth="3.5"
                            strokeLinejoin="round"
                          >
                            {rv.shipment.originPort || rv.shipment.originCountry}
                          </text>
                        </g>

                        {/* Destination Label */}
                        <g transform={`translate(${rv.destXY[0]}, ${rv.destXY[1] + destLabelDy})`}>
                          <text
                            textAnchor="middle"
                            fill="#F8FAFC"
                            fontSize="10"
                            fontWeight="700"
                            paintOrder="stroke"
                            stroke="#091528"
                            strokeWidth="3.5"
                            strokeLinejoin="round"
                          >
                            {rv.shipment.destinationPort}
                          </text>
                        </g>

                        {/* Reference Tag near Current Position */}
                        <g
                          transform={`translate(${rv.currentXY[0]}, ${
                            rv.currentXY[1] < 50 ? rv.currentXY[1] + 22 : rv.currentXY[1] - 14
                          })`}
                        >
                          <rect
                            x="-54"
                            y="-11"
                            width="108"
                            height="18"
                            rx="4"
                            fill="#0F172A"
                            fillOpacity="0.92"
                            stroke={rv.color}
                            strokeWidth="1"
                          />
                          <text
                            x="0"
                            y="1"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="9"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {rv.shipment.referenceNumber}
                          </text>
                        </g>
                      </g>
                    )}
                  </g>
                );
              })}
          </svg>

          {/* Compact Cartographic Legend Overlay (Bottom-Start) */}
          <div className="absolute bottom-3 start-3 flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg bg-[#091528]/85 backdrop-blur-xs border border-slate-700/60 text-[11px] text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-sky-400 inline-block" />
              {isRtl ? 'مسار بحري' : 'Sea lane'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-amber-400 inline-block" />
              {isRtl ? 'مسار بري' : 'Overland'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
              {isRtl ? 'موقع المصنع' : 'Factory Hub'}
            </span>
          </div>
        </div>

        {/* Right/End Synced Shipment Selector & Detail Panel (4 cols on desktop) */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-s border-slate-200/80 dark:border-slate-800 flex flex-col justify-between bg-slate-50/40 dark:bg-slate-900/30">
          {filteredShipments.length === 0 ? (
            <div className="p-6 text-center my-auto">
              <Ship className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {isRtl ? 'لا توجد شحنات ضمن هذا التصنيف' : 'No shipments in this filter'}
              </p>
              <button
                type="button"
                onClick={onOpenShipments}
                className="mt-2 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                {isRtl ? 'تسجيل شحنة جديدة' : 'Register new shipment'}
              </button>
            </div>
          ) : (
            <>
              {/* Selectable Shipment Rows */}
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-[220px] lg:max-h-[210px] overflow-y-auto">
                {filteredShipments.map((s) => {
                  const isSelected = activeShipment?.id === s.id;
                  const isLand = s.shipmentType === 'land';
                  const isAir = s.shipmentType === 'air';
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      className={`w-full text-start px-4 py-3 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/35'
                          : 'hover:bg-white dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <div
                          className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isLand
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : isAir
                                ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {isLand ? (
                            <Truck className="w-3.5 h-3.5" />
                          ) : isAir ? (
                            <Plane className="w-3.5 h-3.5" />
                          ) : (
                            <Ship className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                              {s.referenceNumber}
                            </span>
                            <span className="text-[11px] text-slate-400">·</span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {getModeLabel(s.shipmentType)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                            {s.originPort} ← {s.destinationPort}
                          </div>
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <StatusLabel status={s.status} />
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          {s.eta || '—'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Shipment Telemetry & Checkpoint Inspector */}
              {activeShipment && (
                <div className="p-4 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {isRtl ? 'تفاصيل الشحنة المحددة' : 'Selected Shipment'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                      {activeShipment.poReference || activeShipment.bookingNumber || '—'}
                    </span>
                  </div>

                  <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                    {activeShipment.supplierName}
                  </div>

                  <div className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">
                      {activeShipment.lastLocationName || activeShipment.destinationPort}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <div>
                      <div className="text-slate-400 flex items-center gap-1">
                        <Package className="w-3 h-3" />
                        {isRtl ? 'الحاويات' : 'Units'}
                      </div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {activeShipment.containers?.length || 1}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {isRtl ? 'الوصول ETA' : 'ETA'}
                      </div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                        {activeShipment.eta || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 flex items-center gap-1">
                        <FactoryIcon className="w-3 h-3" />
                        {isRtl ? 'أجرة الشحن' : 'Freight'}
                      </div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums truncate">
                        {formatMoney(activeShipment.freightCost, activeShipment.currency || currency)}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
