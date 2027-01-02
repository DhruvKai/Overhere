import { api } from '@/lib/api';
import { OPT_OUT, RM_REASONS, short, uname, type Plan } from '@/lib/model';
import { useModel, useStore } from '@/lib/store';
import { ReasonSheet } from './ReasonSheet';

/* Leaving a plan, and the host removing someone from one: the plan page and the group chat both offer these. */
export function LeaveSheet({ a, onClose, onLeft }: { a: Plan; onClose: () => void; onLeft?: () => void }) {
  const m = useModel();
  const { run, toast } = useStore();
  return (
    <ReasonSheet title="Leave this plan?" reasons={OPT_OUT} action="Leave the plan"
      intro={`You'll leave "${short(a.desc)}" and its group chat, and can't ask to join it again. ${uname(m, a.host)} and the group see your reason.`}
      note={'"Feel uncomfortable with the group" and "Feel unsafe" stay private: the group only sees that you left, and our team looks at the plan. In danger right now? Call 112.'}
      onClose={onClose}
      onPick={async why => { if (await run(() => api.leaveActivity(a.id, why)) !== undefined) { onClose(); toast('You left the plan'); onLeft?.(); } }} />
  );
}

export function RemoveSheet({ a, who, onClose }: { a: Plan; who: string; onClose: () => void }) {
  const m = useModel();
  const { run, toast } = useStore();
  return (
    <ReasonSheet title={`Remove ${uname(m, who)}?`} reasons={RM_REASONS} action="Remove"
      intro={`${uname(m, who)} leaves the group chat and can't ask to join this plan again. They and the group see your reason.`}
      onClose={onClose}
      onPick={async why => { if (await run(() => api.removeMember(a.id, who, why)) !== undefined) { onClose(); toast('Removed'); } }} />
  );
}
