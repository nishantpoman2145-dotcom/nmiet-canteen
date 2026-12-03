import { CheckCircle2, Clock, Lock, Users } from 'lucide-react';
import { MessStatus } from '../types/mess';

interface StatusIndicatorProps {
  status: MessStatus;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  switch (status) {
    case MessStatus.OPEN:
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Open</span>
        </span>
      );
    case MessStatus.CROWDED:
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 whitespace-nowrap shrink-0">
          <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Crowded</span>
        </span>
      );
    case MessStatus.FINISHING_SOON:
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-700 whitespace-nowrap shrink-0">
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Food Finishing Soon</span>
        </span>
      );
    case MessStatus.CLOSED:
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 whitespace-nowrap shrink-0">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Closed</span>
        </span>
      );
  }
}
