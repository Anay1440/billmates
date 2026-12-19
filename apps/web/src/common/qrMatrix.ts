import QRCode from "qrcode";

export interface QrPoint {
  x: number;
  y: number;
}

export interface QrMatrixLayout {
  moduleCount: number;
  quietZone: number;
  totalSize: number;
  dots: QrPoint[];
  eyes: QrPoint[];
}

const DEFAULT_QUIET_ZONE = 2;
const FINDER_SIZE = 7;

function isInsideFinder(x: number, y: number, moduleCount: number): boolean {
  const inTopLeft = x < FINDER_SIZE && y < FINDER_SIZE;
  const inTopRight = x >= moduleCount - FINDER_SIZE && y < FINDER_SIZE;
  const inBottomLeft = x < FINDER_SIZE && y >= moduleCount - FINDER_SIZE;
  return inTopLeft || inTopRight || inBottomLeft;
}

export function buildQrMatrixLayout(
  value: string,
  quietZone = DEFAULT_QUIET_ZONE,
): QrMatrixLayout {
  const qr = QRCode.create(value, { errorCorrectionLevel: "H" });
  const moduleCount = qr.modules.size;
  const dots: QrPoint[] = [];

  for (let y = 0; y < moduleCount; y += 1) {
    for (let x = 0; x < moduleCount; x += 1) {
      if (!qr.modules.get(x, y)) continue;
      if (isInsideFinder(x, y, moduleCount)) continue;
      dots.push({ x: x + quietZone, y: y + quietZone });
    }
  }

  const eyeOffset = moduleCount - FINDER_SIZE + quietZone;
  const eyes: QrPoint[] = [
    { x: quietZone, y: quietZone },
    { x: eyeOffset, y: quietZone },
    { x: quietZone, y: eyeOffset },
  ];

  return {
    moduleCount,
    quietZone,
    totalSize: moduleCount + quietZone * 2,
    dots,
    eyes,
  };
}
