import { Shield } from "lucide-react";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg border border-violet-300/20 bg-violet-400/10 text-violet-200">
        <Shield aria-hidden="true" size={17} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="text-[0.94rem] font-bold tracking-[0.17em] text-slate-100">
          PAYNIX
        </span>
      )}
    </span>
  );
}
