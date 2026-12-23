import { BRUSH_SIZES, DRAW_COLORS } from '../utils/canvas.js';

export function DrawingToolbar({
  tool,
  color,
  brushSize,
  strokeCount,
  disabled = false,
  onToolChange,
  onColorChange,
  onBrushSizeChange,
  onUndo,
  onClear,
}) {
  return (
    <div
      className="drawing-toolbar"
      role="toolbar"
      aria-label="Drawing tools"
      data-testid="drawing-toolbar"
    >
      <div className="toolbar-group toolbar-colors" aria-label="Color palette">
        {DRAW_COLORS.map((swatch) => {
          const isActive = tool === 'brush' && color === swatch;
          return (
            <button
              key={swatch}
              type="button"
              className={`color-swatch ${isActive ? 'color-swatch--active' : ''} ${
                swatch === '#ffffff' ? 'color-swatch--white' : ''
              }`}
              style={{ backgroundColor: swatch }}
              aria-label={`Select color ${swatch}`}
              aria-pressed={isActive}
              disabled={disabled}
              onClick={() => {
                onToolChange('brush');
                onColorChange(swatch);
              }}
              data-testid={`color-${swatch.slice(1)}`}
            />
          );
        })}
      </div>

      <div className="toolbar-group toolbar-tools">
        <button
          type="button"
          className={`tool-btn ${tool === 'brush' ? 'tool-btn--active' : ''}`}
          disabled={disabled}
          aria-pressed={tool === 'brush'}
          onClick={() => onToolChange('brush')}
          data-testid="tool-brush"
        >
          🖌️ Brush
        </button>
        <button
          type="button"
          className={`tool-btn ${tool === 'eraser' ? 'tool-btn--active' : ''}`}
          disabled={disabled}
          aria-pressed={tool === 'eraser'}
          onClick={() => onToolChange('eraser')}
          data-testid="tool-eraser"
        >
          🧽 Eraser
        </button>
      </div>

      <div className="toolbar-group toolbar-sizes" aria-label="Brush sizes">
        {BRUSH_SIZES.map((size) => {
          const isActive = brushSize === size;
          const dotSize = Math.max(6, Math.min(20, size * 0.72));
          return (
            <button
              key={size}
              type="button"
              className={`size-btn ${isActive ? 'size-btn--active' : ''}`}
              aria-label={`Brush size ${size}`}
              aria-pressed={isActive}
              disabled={disabled}
              onClick={() => onBrushSizeChange(size)}
              data-testid={`size-${size}`}
            >
              <span
                className="size-dot"
                style={{ width: `${dotSize}px`, height: `${dotSize}px` }}
              />
            </button>
          );
        })}
      </div>

      <div className="toolbar-group toolbar-actions">
        <button
          type="button"
          className="tool-btn tool-btn--action"
          disabled={disabled || strokeCount === 0}
          onClick={onUndo}
          data-testid="tool-undo"
        >
          ↩ Undo
        </button>
        <button
          type="button"
          className="tool-btn tool-btn--danger"
          disabled={disabled || strokeCount === 0}
          onClick={onClear}
          data-testid="tool-clear"
        >
          🗑 Clear
        </button>
      </div>
    </div>
  );
}
