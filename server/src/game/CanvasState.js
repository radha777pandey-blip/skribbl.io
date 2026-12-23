import { validateObjectPayload } from '../utils/validation.js';

export const CANVAS_LIMITS = {
  ALLOWED_TOOLS: new Set(['brush', 'eraser']),
  HEX_COLOR_REGEX: /^#[0-9a-fA-F]{6}$/,
  ERASER_COLOR: '#ffffff',
  DEFAULT_COLOR: '#0f172a',
  MIN_BRUSH_SIZE: 1,
  MAX_BRUSH_SIZE: 40,
  MAX_POINTS_PER_BATCH: 80,
  MAX_POINTS_PER_STROKE: 2000,
  MAX_STROKES_PER_ROUND: 400,
  MAX_STROKE_ID_LENGTH: 64,
};

const roundCoord = (value) => Math.round(value * 10000) / 10000;

export function normalizePointInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: roundCoord(x), y: roundCoord(y) };
}

export function validateStrokeId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > CANVAS_LIMITS.MAX_STROKE_ID_LENGTH) {
    return null;
  }
  return trimmed;
}

export function validateBrushSize(raw) {
  const size = Number(raw);
  if (
    !Number.isFinite(size) ||
    size < CANVAS_LIMITS.MIN_BRUSH_SIZE ||
    size > CANVAS_LIMITS.MAX_BRUSH_SIZE
  ) {
    return null;
  }
  return Math.round(size);
}

export function validateTool(raw) {
  if (typeof raw !== 'string' || !CANVAS_LIMITS.ALLOWED_TOOLS.has(raw)) {
    return null;
  }
  return raw;
}

export function validateColor(raw, tool) {
  if (tool === 'eraser') return CANVAS_LIMITS.ERASER_COLOR;
  if (typeof raw !== 'string' || !CANVAS_LIMITS.HEX_COLOR_REGEX.test(raw)) {
    return null;
  }
  return raw.toLowerCase();
}

export function validatePointBatch(rawPoints, maxCount = CANVAS_LIMITS.MAX_POINTS_PER_BATCH) {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) return null;
  if (rawPoints.length > maxCount) return null;

  const validated = [];
  for (let i = 0; i < rawPoints.length; i += 1) {
    const pt = normalizePointInput(rawPoints[i]);
    if (!pt) return null;
    validated.push(pt);
  }
  return validated;
}

const cloneStroke = (stroke) => ({
  id: stroke.id,
  playerId: stroke.playerId,
  tool: stroke.tool,
  color: stroke.color,
  size: stroke.size,
  points: stroke.points.map((p) => ({ x: p.x, y: p.y })),
  createdAt: stroke.createdAt,
});

const fail = (code, message) => ({ ok: false, error: { code, message } });

/**
 * Stores and validates per-round drawing strokes in normalized [0, 1] coordinates.
 */
export class CanvasState {
  constructor() {
    this.strokes = [];
    this.activeStrokes = new Map();
  }

  get strokeCount() {
    return this.strokes.length;
  }

  startStroke(playerId, payload) {
    const check = validateObjectPayload(payload);
    if (!check.ok) return check;
    payload = check.value;

    if (this.strokes.length + this.activeStrokes.size >= CANVAS_LIMITS.MAX_STROKES_PER_ROUND) {
      return fail(
        'CANVAS_LIMIT_REACHED',
        'Maximum stroke count reached for this round. Clear the canvas to keep drawing.'
      );
    }

    const id = validateStrokeId(payload.id ?? payload.strokeId);
    if (!id) {
      return fail('INVALID_STROKE', 'Stroke must include a valid ID.');
    }

    if (this.activeStrokes.has(id) || this.strokes.some((s) => s.id === id)) {
      return fail('DUPLICATE_STROKE', 'Duplicate stroke ID.');
    }

    const tool = validateTool(payload.tool ?? 'brush');
    if (!tool) {
      return fail('INVALID_TOOL', 'Unsupported drawing tool.');
    }

    const color = validateColor(payload.color, tool);
    if (!color) {
      return fail('INVALID_COLOR', 'Stroke color must be a 6-digit hex code.');
    }

    const size = validateBrushSize(payload.size);
    if (size === null) {
      return fail(
        'INVALID_SIZE',
        `Brush size must be between ${CANVAS_LIMITS.MIN_BRUSH_SIZE} and ${CANVAS_LIMITS.MAX_BRUSH_SIZE}.`
      );
    }

    const initialPoints = payload.point
      ? validatePointBatch([payload.point], 1)
      : validatePointBatch(payload.points, CANVAS_LIMITS.MAX_POINTS_PER_BATCH);
    if (!initialPoints) {
      return fail('INVALID_POINTS', 'Stroke must start with valid normalized coordinates (0–1).');
    }

    const stroke = {
      id,
      playerId,
      tool,
      color,
      size,
      points: initialPoints,
      createdAt: Date.now(),
    };

    this.activeStrokes.set(id, stroke);
    return { ok: true, stroke: cloneStroke(stroke) };
  }

  appendPoints(playerId, payload) {
    const check = validateObjectPayload(payload);
    if (!check.ok) return check;
    payload = check.value;

    const id = validateStrokeId(payload.strokeId ?? payload.id);
    if (!id) {
      return fail('INVALID_STROKE', 'Invalid stroke ID.');
    }

    const active = this.activeStrokes.get(id);
    if (!active) {
      return fail('STROKE_NOT_FOUND', 'Stroke is not active.');
    }

    if (active.playerId !== playerId) {
      return fail('NOT_STROKE_OWNER', 'You cannot modify another player stroke.');
    }

    const points = validatePointBatch(payload.points, CANVAS_LIMITS.MAX_POINTS_PER_BATCH);
    if (!points) {
      return fail('INVALID_POINTS', 'Invalid or oversized point batch.');
    }

    if (active.points.length + points.length > CANVAS_LIMITS.MAX_POINTS_PER_STROKE) {
      return fail('STROKE_TOO_LARGE', 'Stroke exceeded maximum allowed points.');
    }

    active.points.push(...points);
    return { ok: true, strokeId: id, points };
  }

  endStroke(playerId, payload) {
    const check = validateObjectPayload(payload);
    if (!check.ok) return check;
    payload = check.value;

    const id = validateStrokeId(payload.strokeId ?? payload.id);
    if (!id) {
      return fail('INVALID_STROKE', 'Invalid stroke ID.');
    }

    const active = this.activeStrokes.get(id);
    if (!active) {
      return fail('STROKE_NOT_FOUND', 'Stroke is not active.');
    }

    if (active.playerId !== playerId) {
      return fail('NOT_STROKE_OWNER', 'You cannot finalize another player stroke.');
    }

    let finalPoints = [];
    if (Array.isArray(payload.points) && payload.points.length > 0) {
      const validated = validatePointBatch(
        payload.points,
        CANVAS_LIMITS.MAX_POINTS_PER_BATCH
      );
      if (!validated) {
        return fail('INVALID_POINTS', 'Invalid trailing points.');
      }
      if (active.points.length + validated.length <= CANVAS_LIMITS.MAX_POINTS_PER_STROKE) {
        active.points.push(...validated);
        finalPoints = validated;
      }
    }

    this.activeStrokes.delete(id);
    this.strokes.push(active);

    return { ok: true, strokeId: id, points: finalPoints, stroke: cloneStroke(active) };
  }

  addCompleteStroke(playerId, payload) {
    const check = validateObjectPayload(payload);
    if (!check.ok) return check;
    payload = check.value;

    if (this.strokes.length >= CANVAS_LIMITS.MAX_STROKES_PER_ROUND) {
      return fail(
        'CANVAS_LIMIT_REACHED',
        'Maximum stroke count reached for this round. Clear the canvas to keep drawing.'
      );
    }

    const id = validateStrokeId(payload.id ?? payload.strokeId);
    if (!id) {
      return fail('INVALID_STROKE', 'Stroke must include a valid ID.');
    }

    if (this.strokes.some((s) => s.id === id)) {
      return fail('DUPLICATE_STROKE', 'Duplicate stroke ID.');
    }

    const tool = validateTool(payload.tool ?? 'brush');
    if (!tool) {
      return fail('INVALID_TOOL', 'Unsupported drawing tool.');
    }

    const color = validateColor(payload.color, tool);
    if (!color) {
      return fail('INVALID_COLOR', 'Stroke color must be a 6-digit hex code.');
    }

    const size = validateBrushSize(payload.size);
    if (size === null) {
      return fail(
        'INVALID_SIZE',
        `Brush size must be between ${CANVAS_LIMITS.MIN_BRUSH_SIZE} and ${CANVAS_LIMITS.MAX_BRUSH_SIZE}.`
      );
    }

    const points = validatePointBatch(
      payload.points,
      CANVAS_LIMITS.MAX_POINTS_PER_STROKE
    );
    if (!points) {
      return fail('INVALID_POINTS', 'Stroke points must be a non-empty array of normalized coordinates.');
    }

    const stroke = {
      id,
      playerId,
      tool,
      color,
      size,
      points,
      createdAt: Date.now(),
    };

    this.strokes.push(stroke);
    return { ok: true, stroke: cloneStroke(stroke) };
  }

  undoLastStroke() {
    if (this.activeStrokes.size > 0) {
      const lastKey = [...this.activeStrokes.keys()].pop();
      this.activeStrokes.delete(lastKey);
      return {
        ok: true,
        removedStrokeId: lastKey,
        strokes: this.getHistory(),
      };
    }

    if (this.strokes.length === 0) {
      return { ok: true, removedStrokeId: null, strokes: [] };
    }

    const removed = this.strokes.pop();
    return {
      ok: true,
      removedStrokeId: removed.id,
      strokes: this.getHistory(),
    };
  }

  clear() {
    this.strokes = [];
    this.activeStrokes.clear();
  }

  getHistory() {
    const finalized = this.strokes.map(cloneStroke);
    const pending = [...this.activeStrokes.values()].map(cloneStroke);
    return [...finalized, ...pending];
  }
}
