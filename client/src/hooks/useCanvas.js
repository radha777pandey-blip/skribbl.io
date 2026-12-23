import { useCallback, useEffect, useRef, useState } from 'react';
import { socket } from '../services/socket.js';
import { DEFAULT_TOOL_STATE, createStrokeId } from '../utils/canvas.js';
import { SOCKET_EVENTS } from '../utils/constants.js';

const MOVE_BATCH_INTERVAL_MS = 25;
const MAX_POINTS_PER_BATCH = 60;

/**
 * Synchronizes canvas stroke history with Socket.IO while keeping local
 * drawing instantaneous and preventing duplicate rendering for the drawer.
 */
export function useCanvas({ active }) {
  const [tool, setTool] = useState(DEFAULT_TOOL_STATE.tool);
  const [color, setColor] = useState(DEFAULT_TOOL_STATE.color);
  const [brushSize, setBrushSize] = useState(DEFAULT_TOOL_STATE.size);
  const [strokeCount, setStrokeCount] = useState(0);

  // Ordered finalized + remote active strokes
  const strokesRef = useRef([]);
  const activeRemoteStrokesRef = useRef(new Map());
  const localStrokeRef = useRef(null);
  const pendingPointsRef = useRef([]);
  const flushTimerRef = useRef(null);

  // Subscribers notified when strokes change so DrawingCanvas repaints without React re-renders per point
  const listenersRef = useRef(new Set());

  const notifyRepaint = useCallback(() => {
    const allStrokes = [
      ...strokesRef.current,
      ...activeRemoteStrokesRef.current.values(),
      ...(localStrokeRef.current ? [localStrokeRef.current] : []),
    ];
    for (const listener of listenersRef.current) {
      listener(allStrokes);
    }
  }, []);

  const subscribe = useCallback(
    (listener) => {
      listenersRef.current.add(listener);
      // Immediately send current snapshot to newly mounted canvas
      listener([
        ...strokesRef.current,
        ...activeRemoteStrokesRef.current.values(),
        ...(localStrokeRef.current ? [localStrokeRef.current] : []),
      ]);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
    []
  );

  const clearFlushTimer = useCallback(() => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const resetLocalCanvas = useCallback(() => {
    clearFlushTimer();
    strokesRef.current = [];
    activeRemoteStrokesRef.current.clear();
    localStrokeRef.current = null;
    pendingPointsRef.current = [];
    setStrokeCount(0);
    notifyRepaint();
  }, [clearFlushTimer, notifyRepaint]);

  const flushMoveBatch = useCallback(() => {
    clearFlushTimer();
    const localStroke = localStrokeRef.current;
    if (!localStroke || pendingPointsRef.current.length === 0) return;

    while (pendingPointsRef.current.length > 0) {
      const batch = pendingPointsRef.current.splice(0, MAX_POINTS_PER_BATCH);
      socket.emit(SOCKET_EVENTS.DRAW_MOVE, {
        strokeId: localStroke.id,
        points: batch,
      });
    }
  }, [clearFlushTimer]);

  const startLocalStroke = useCallback(
    (point) => {
      const stroke = {
        id: createStrokeId(),
        playerId: socket.id,
        tool,
        color: tool === 'eraser' ? '#ffffff' : color,
        size: brushSize,
        points: [point],
        createdAt: Date.now(),
      };

      localStrokeRef.current = stroke;
      pendingPointsRef.current = [];
      notifyRepaint();

      socket.emit(SOCKET_EVENTS.DRAW_START, {
        id: stroke.id,
        tool: stroke.tool,
        color: stroke.color,
        size: stroke.size,
        point,
      });
    },
    [brushSize, color, notifyRepaint, tool]
  );

  const moveLocalStroke = useCallback(
    (point) => {
      const localStroke = localStrokeRef.current;
      if (!localStroke) return;

      const last = localStroke.points[localStroke.points.length - 1];
      if (last && last.x === point.x && last.y === point.y) return;

      localStroke.points.push(point);
      pendingPointsRef.current.push(point);
      notifyRepaint();

      if (pendingPointsRef.current.length >= MAX_POINTS_PER_BATCH) {
        flushMoveBatch();
      } else if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(flushMoveBatch, MOVE_BATCH_INTERVAL_MS);
      }
    },
    [flushMoveBatch, notifyRepaint]
  );

  const endLocalStroke = useCallback(() => {
    const localStroke = localStrokeRef.current;
    if (!localStroke) return;

    clearFlushTimer();
    const trailingPoints = pendingPointsRef.current.splice(0, MAX_POINTS_PER_BATCH);
    const remainingChunks = [];
    while (pendingPointsRef.current.length > 0) {
      remainingChunks.push(pendingPointsRef.current.splice(0, MAX_POINTS_PER_BATCH));
    }

    for (const chunk of remainingChunks) {
      socket.emit(SOCKET_EVENTS.DRAW_MOVE, {
        strokeId: localStroke.id,
        points: chunk,
      });
    }

    strokesRef.current.push(localStroke);
    localStrokeRef.current = null;
    setStrokeCount(strokesRef.current.length);
    notifyRepaint();

    socket.emit(SOCKET_EVENTS.DRAW_END, {
      strokeId: localStroke.id,
      points: trailingPoints,
    });
  }, [clearFlushTimer, notifyRepaint]);

  const undo = useCallback(() => {
    if (localStrokeRef.current) {
      endLocalStroke();
    }
    socket.emit(SOCKET_EVENTS.DRAW_UNDO, {});
  }, [endLocalStroke]);

  const clearCanvas = useCallback(() => {
    clearFlushTimer();
    pendingPointsRef.current = [];
    localStrokeRef.current = null;
    socket.emit(SOCKET_EVENTS.CANVAS_CLEAR, {});
  }, [clearFlushTimer]);

  const requestHistory = useCallback(() => {
    socket.emit(SOCKET_EVENTS.CANVAS_HISTORY, {});
  }, []);

  useEffect(() => {
    if (active) {
      requestHistory();
    }
  }, [active, requestHistory]);

  useEffect(() => {
    const handleDrawStart = (stroke) => {
      if (!stroke || stroke.playerId === socket.id) return;
      activeRemoteStrokesRef.current.set(stroke.id, {
        ...stroke,
        points: Array.isArray(stroke.points) ? [...stroke.points] : [],
      });
      notifyRepaint();
    };

    const handleDrawMove = ({ strokeId, playerId, points }) => {
      if (!strokeId || playerId === socket.id || !Array.isArray(points)) return;
      const target = activeRemoteStrokesRef.current.get(strokeId);
      if (!target) return;
      target.points.push(...points);
      notifyRepaint();
    };

    const handleDrawEnd = ({ strokeId, playerId, stroke }) => {
      if (playerId === socket.id) return;
      const pending = activeRemoteStrokesRef.current.get(strokeId);
      activeRemoteStrokesRef.current.delete(strokeId);

      const finalized = stroke ?? pending;
      if (finalized && !strokesRef.current.some((s) => s.id === finalized.id)) {
        strokesRef.current.push(finalized);
        setStrokeCount(strokesRef.current.length);
      }
      notifyRepaint();
    };

    const handleDrawData = (stroke) => {
      if (!stroke || stroke.playerId === socket.id) return;
      if (!strokesRef.current.some((s) => s.id === stroke.id)) {
        strokesRef.current.push(stroke);
        setStrokeCount(strokesRef.current.length);
        notifyRepaint();
      }
    };

    const handleUndo = ({ strokes }) => {
      if (Array.isArray(strokes)) {
        clearFlushTimer();
        pendingPointsRef.current = [];
        localStrokeRef.current = null;
        activeRemoteStrokesRef.current.clear();
        strokesRef.current = strokes;
        setStrokeCount(strokes.length);
        notifyRepaint();
      }
    };

    const handleClear = () => {
      resetLocalCanvas();
    };

    const handleHistory = ({ strokes }) => {
      if (!Array.isArray(strokes)) return;
      activeRemoteStrokesRef.current.clear();
      strokesRef.current = strokes;
      setStrokeCount(strokes.length);
      notifyRepaint();
    };

    const handleRoundStarted = () => {
      resetLocalCanvas();
    };

    const handlePlayAgain = () => {
      resetLocalCanvas();
    };

    const handleReconnect = () => {
      if (active) {
        requestHistory();
      }
    };

    socket.on(SOCKET_EVENTS.DRAW_START, handleDrawStart);
    socket.on(SOCKET_EVENTS.DRAW_MOVE, handleDrawMove);
    socket.on(SOCKET_EVENTS.DRAW_END, handleDrawEnd);
    socket.on(SOCKET_EVENTS.DRAW_DATA, handleDrawData);
    socket.on(SOCKET_EVENTS.DRAW_UNDO, handleUndo);
    socket.on(SOCKET_EVENTS.CANVAS_CLEAR, handleClear);
    socket.on(SOCKET_EVENTS.CANVAS_HISTORY, handleHistory);
    socket.on(SOCKET_EVENTS.ROUND_STARTED, handleRoundStarted);
    socket.on(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off(SOCKET_EVENTS.DRAW_START, handleDrawStart);
      socket.off(SOCKET_EVENTS.DRAW_MOVE, handleDrawMove);
      socket.off(SOCKET_EVENTS.DRAW_END, handleDrawEnd);
      socket.off(SOCKET_EVENTS.DRAW_DATA, handleDrawData);
      socket.off(SOCKET_EVENTS.DRAW_UNDO, handleUndo);
      socket.off(SOCKET_EVENTS.CANVAS_CLEAR, handleClear);
      socket.off(SOCKET_EVENTS.CANVAS_HISTORY, handleHistory);
      socket.off(SOCKET_EVENTS.ROUND_STARTED, handleRoundStarted);
      socket.off(SOCKET_EVENTS.PLAY_AGAIN, handlePlayAgain);
      socket.off('connect', handleReconnect);
    };
  }, [active, clearFlushTimer, notifyRepaint, requestHistory, resetLocalCanvas]);

  return {
    tool,
    setTool,
    color,
    setColor,
    brushSize,
    setBrushSize,
    strokeCount,
    subscribe,
    startLocalStroke,
    moveLocalStroke,
    endLocalStroke,
    undo,
    clearCanvas,
    requestHistory,
    resetLocalCanvas,
  };
}
