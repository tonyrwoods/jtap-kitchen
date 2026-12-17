import { statusMeta, TONE_CLASSES } from "./supportConstants";

export default function TicketStatusBadge({ status }) {
  const meta = statusMeta(status);
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold font-body ${
        TONE_CLASSES[meta.tone] || TONE_CLASSES.gray
      }`}
    >
      {meta.label}
    </span>
  );
}