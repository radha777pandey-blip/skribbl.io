export const CANVAS_REFERENCE_WIDTH = 800;
export const CANVAS_BACKGROUND_COLOR = '#ffffff';
export const ERASER_COLOR = '#ffffff';

export const DRAW_COLORS = [
  '#0f172a',
  '#64748b',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#84cc16',
  '#16a34a',
  '#06b6d4',
  '#2563eb',
  '#4f46e5',
  '#9333ea',
  '#ec4899',
  '#92400e',
];

export const BRUSH_SIZES = [3, 6, 12, 20, 30];

export const DEFAULT_TOOL_STATE = {
  tool: 'brush',
  color: '#0f172a',
  size: 6,
};

export function createStrokeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const roundCoord = (value) => Math.round(value * 10000) / 10000;

export function normalizePointerPoint(clientX, clientY, rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  return {
    x: roundCoord(clamp01((clientX - rect.left) / rect.width)),
    y: roundCoord(clamp01((clientY - rect.top) / rect.height)),
  };
}

export function getScaledLineWidth(strokeSize, canvasWidth) {
  const safeWidth = Math.max(1, canvasWidth);
  return Math.max(1, (strokeSize / CANVAS_REFERENCE_WIDTH) * safeWidth);
}

export function drawStroke(ctx, stroke, width, height) {
  if (!ctx || !stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) {
    return;
  }

  const color = stroke.tool === 'eraser' ? ERASER_COLOR : stroke.color;
  const lineWidth = getScaledLineWidth(stroke.size, width);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const pts = stroke.points;

  if (pts.length === 1) {
    const x = pts[0].x * width;
    const y = pts[0].y * height;
    ctx.beginPath();
    ctx.arc(x, y, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x * width, pts[0].y * height);

  if (pts.length === 2) {
    ctx.lineTo(pts[1].x * width, pts[1].y * height);
  } else {
    for (let i = 1; i < pts.length - 1; i += 1) {
      const currX = pts[i].x * width;
      const currY = pts[i].y * height;
      const midX = (currX + pts[i + 1].x * width) / 2;
      const midY = (currY + pts[i + 1].y * height) / 2;
      ctx.quadraticCurveTo(currX, currY, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
  }

  ctx.stroke();
  ctx.restore();
}

export function redrawCanvas(ctx, strokes, width, height) {
  if (!ctx) return;

  ctx.save();
  ctx.fillStyle = CANVAS_BACKGROUND_COLOR;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  if (!Array.isArray(strokes)) return;
  for (let i = 0; i < strokes.length; i += 1) {
    drawStroke(ctx, strokes[i], width, height);
  }
}
