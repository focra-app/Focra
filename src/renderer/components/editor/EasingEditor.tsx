import { parseCubicBezier } from '../../lib/easing/presets';

interface EasingEditorProps {
  value?: string;
  onChange: (cubicBezierStr: string) => void;
}

export default function EasingEditor({
  value = 'cubic-bezier(0.25, 0.1, 0.25, 1)',
  onChange,
}: EasingEditorProps) {
  const [p1x, p1y, p2x, p2y] = parseCubicBezier(value);

  const handleP1XChange = (val: number) => {
    onChange(
      `cubic-bezier(${val.toFixed(2)}, ${p1y.toFixed(2)}, ${p2x.toFixed(2)}, ${p2y.toFixed(2)})`
    );
  };

  const handleP1YChange = (val: number) => {
    onChange(
      `cubic-bezier(${p1x.toFixed(2)}, ${val.toFixed(2)}, ${p2x.toFixed(2)}, ${p2y.toFixed(2)})`
    );
  };

  const handleP2XChange = (val: number) => {
    onChange(
      `cubic-bezier(${p1x.toFixed(2)}, ${p1y.toFixed(2)}, ${val.toFixed(2)}, ${p2y.toFixed(2)})`
    );
  };

  const handleP2YChange = (val: number) => {
    onChange(
      `cubic-bezier(${p1x.toFixed(2)}, ${p1y.toFixed(2)}, ${p2x.toFixed(2)}, ${val.toFixed(2)})`
    );
  };

  // Generate SVG path for cubic-bezier curve: (0,0) -> (p1x, p1y) -> (p2x, p2y) -> (1,1)
  // In SVG coordinates, (0,0) is top-left, so we flip y: 1 - y
  const width = 120;
  const height = 120;
  const padding = 10;
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;

  const x0 = padding;
  const y0 = height - padding;
  const x1 = padding + innerW;
  const y1 = padding;

  const cx1 = padding + p1x * innerW;
  const cy1 = height - padding - p1y * innerH;

  const cx2 = padding + p2x * innerW;
  const cy2 = height - padding - p2y * innerH;

  const svgPath = `M ${x0} ${y0} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x1} ${y1}`;

  return (
    <div className="space-y-3 p-3 bg-bg-tertiary rounded-lg border border-border">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-primary">Custom Curve</span>
        <span className="text-[10px] font-mono text-text-muted">{value}</span>
      </div>

      {/* SVG Preview */}
      <div className="flex justify-center">
        <svg width={width} height={height} className="bg-bg-secondary rounded border border-border">
          {/* Grid lines */}
          <line
            x1={padding}
            y1={y0}
            x2={x1}
            y2={y0}
            stroke="rgba(255,255,255,0.1)"
            strokeDasharray="2,2"
          />
          <line
            x1={padding}
            y1={y1}
            x2={x1}
            y2={y1}
            stroke="rgba(255,255,255,0.1)"
            strokeDasharray="2,2"
          />
          <line
            x1={padding}
            y1={y0}
            x2={padding}
            y2={y1}
            stroke="rgba(255,255,255,0.1)"
            strokeDasharray="2,2"
          />
          <line
            x1={x1}
            y1={y0}
            x2={x1}
            y2={y1}
            stroke="rgba(255,255,255,0.1)"
            strokeDasharray="2,2"
          />

          {/* Control point lines */}
          <line
            x1={x0}
            y1={y0}
            x2={cx1}
            y2={cy1}
            stroke="rgba(139, 92, 246, 0.4)"
            strokeWidth="1.5"
          />
          <line
            x1={x1}
            y1={y1}
            x2={cx2}
            y2={cy2}
            stroke="rgba(139, 92, 246, 0.4)"
            strokeWidth="1.5"
          />

          {/* Bezier curve */}
          <path d={svgPath} fill="none" stroke="#8b5cf6" strokeWidth="2.5" />

          {/* Control points */}
          <circle cx={cx1} cy={cy1} r="4" fill="#8b5cf6" />
          <circle cx={cx2} cy={cy2} r="4" fill="#8b5cf6" />

          {/* Start and end points */}
          <circle cx={x0} cy={y0} r="3" fill="#ffffff" />
          <circle cx={x1} cy={y1} r="3" fill="#ffffff" />
        </svg>
      </div>

      {/* Sliders for control points */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-text-secondary">
            <span>P1 X</span>
            <span>{p1x.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={p1x}
            onChange={e => handleP1XChange(parseFloat(e.target.value))}
            className="w-full accent-accent cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-text-secondary">
            <span>P1 Y</span>
            <span>{p1y.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={1.5}
            step={0.01}
            value={p1y}
            onChange={e => handleP1YChange(parseFloat(e.target.value))}
            className="w-full accent-accent cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-text-secondary">
            <span>P2 X</span>
            <span>{p2x.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={p2x}
            onChange={e => handleP2XChange(parseFloat(e.target.value))}
            className="w-full accent-accent cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-text-secondary">
            <span>P2 Y</span>
            <span>{p2y.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={1.5}
            step={0.01}
            value={p2y}
            onChange={e => handleP2YChange(parseFloat(e.target.value))}
            className="w-full accent-accent cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
