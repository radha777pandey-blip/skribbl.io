import { useEffect, useRef } from 'react';
import { normalizePointerPoint, redrawCanvas } from '../utils/canvas.js';

export function DrawingCanvas({
  canDraw,
  subscribe,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const latestStrokesRef = useRef([]);
  const sizeRef = useRef({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;

    const ctx = canvas.getContext('2d');

    const resizeAndRedraw = () => {
      const width = Math.max(1, Math.floor(container.clientWidth));
      const height = Math.max(1, Math.floor(container.clientHeight));
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const backingWidth = Math.floor(width * dpr);
      const backingHeight = Math.floor(height * dpr);

      if (
        sizeRef.current.width === width &&
        sizeRef.current.height === height &&
        canvas.width === backingWidth &&
        canvas.height === backingHeight
      ) {
        return;
      }

      sizeRef.current = { width, height };
      canvas.width = backingWidth;
      canvas.height = backingHeight;

      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        redrawCanvas(ctx, latestStrokesRef.current, width, height);
      }
    };

    const unsubscribe = subscribe((strokes) => {
      latestStrokesRef.current = strokes;
      const { width, height } = sizeRef.current;
      if (ctx && width > 0 && height > 0) {
        redrawCanvas(ctx, strokes, width, height);
      }
    });

    resizeAndRedraw();

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resizeAndRedraw);
      observer.observe(container);
    } else {
      window.addEventListener('resize', resizeAndRedraw);
    }

    return () => {
      unsubscribe();
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener('resize', resizeAndRedraw);
      }
    };
  }, [subscribe]);

  // Stop active stroke safely if drawing permission is revoked mid-stroke (e.g., round ends)
  useEffect(() => {
    if (!canDraw && isDrawingRef.current) {
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      onStrokeEnd?.();
    }
  }, [canDraw, onStrokeEnd]);

  const handlePointerDown = (e) => {
    if (!canDraw) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const point = normalizePointerPoint(e.clientX, e.clientY, rect);

    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic tests
    }

    onStrokeStart?.(point);
  };

  const handlePointerMove = (e) => {
    if (!canDraw || !isDrawingRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
      return;
    }

    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const point = normalizePointerPoint(e.clientX, e.clientY, rect);
    onStrokeMove?.(point);
  };

  const finishStroke = (e) => {
    if (!isDrawingRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
      return;
    }

    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && activePointerIdRef.current !== null) {
      try {
        if (canvas.hasPointerCapture(activePointerIdRef.current)) {
          canvas.releasePointerCapture(activePointerIdRef.current);
        }
      } catch {
        // Ignore if capture was already released
      }
    }
    activePointerIdRef.current = null;
    onStrokeEnd?.();
  };

  return (
    <div
      ref={containerRef}
      className={`canvas-frame ${canDraw ? 'canvas-frame--drawable' : 'canvas-frame--readonly'}`}
      data-testid="canvas-container"
    >
      <canvas
        ref={canvasRef}
        className="drawing-canvas"
        aria-label={canDraw ? 'Drawing canvas (active)' : 'Drawing canvas (read-only)'}
        data-testid="drawing-canvas"
        data-can-draw={canDraw ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
    </div>
  );
}
