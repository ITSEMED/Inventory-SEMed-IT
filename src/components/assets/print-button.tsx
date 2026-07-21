"use client";

export function PrintButton({ children, hidePrint = false }: { children?: React.ReactNode; hidePrint?: boolean }) {
  return (
    <div className="print:hidden flex items-center gap-3 border-b bg-gray-100 px-4 py-3">
      {!hidePrint && (
        <button
          onClick={() => window.print()}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          🖨️ พิมพ์
        </button>
      )}
      {children}
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <a
        href="javascript:history.back()"
        className="ml-auto rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        ← กลับ
      </a>
    </div>
  );
}
