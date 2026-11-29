import React, { useMemo } from 'react';

/**
 * Deterministic simulated QR graphic linked visually to a table number (1..8).
 */
export default function QrCodeGraphic({ tableId = '1', size = 148 }) {
  const modules = 21;

  const cells = useMemo(() => {
    const seedNum = Number(tableId) || 1;
    const isFinder = (r, c) => {
      const inTopLeft = r < 7 && c < 7;
      const inTopRight = r < 7 && c >= modules - 7;
      const inBottomLeft = r >= modules - 7 && c < 7;
      return inTopLeft || inTopRight || inBottomLeft;
    };

    const finderValue = (r, c) => {
      const lr = r >= modules - 7 ? r - (modules - 7) : r;
      const lc = c >= modules - 7 ? c - (modules - 7) : c;
      if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
      if (lr === 1 || lr === 5 || lc === 1 || lc === 5) return false;
      return lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
    };

    const list = [];
    for (let r = 0; r < modules; r += 1) {
      for (let c = 0; c < modules; c += 1) {
        let on = false;
        if (isFinder(r, c)) {
          on = finderValue(r, c);
        } else if (
          (r === 7 && (c < 8 || c >= modules - 8)) ||
          (c === 7 && (r < 8 || r >= modules - 8))
        ) {
          on = false;
        } else if (r === 6 || c === 6) {
          on = (r + c) % 2 === 0;
        } else {
          const hash =
            ((r + 3) * 37 + (c + 5) * 53 + seedNum * 97 + r * c * (seedNum + 7)) % 11;
          on = hash < 5;
        }
        if (on) {
          list.push({ r, c });
        }
      }
    }
    return list;
  }, [tableId]);

  return (
    <div className="inline-flex flex-col items-center rounded-2xl border-2 border-[#D97706]/40 bg-[#FFFDF9] p-3.5 shadow-md">
      <div className="relative rounded-xl bg-white p-2.5 ring-1 ring-[#1E1612]/10">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${modules} ${modules}`}
          role="img"
          aria-label={`Simulated QR code for Table ${tableId}`}
          className="block"
        >
          <rect width={modules} height={modules} fill="#FFFFFF" />
          {cells.map((cell) => (
            <rect
              key={`${cell.r}-${cell.c}`}
              x={cell.c}
              y={cell.r}
              width={0.92}
              height={0.92}
              rx={0.14}
              fill="#1E1612"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-lg border border-[#D97706] bg-[#1E1612] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#FAF5EE] shadow">
            T{tableId}
          </span>
        </div>
      </div>
      <span className="mt-2 font-mono text-xs font-semibold text-[#6B574B]">
        /table/{tableId}
      </span>
    </div>
  );
}
