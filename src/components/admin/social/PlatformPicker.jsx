import { Instagram, Facebook, Linkedin } from "lucide-react";

export const SOCIAL_PLATFORMS = [
  { id: "instagram", label: "Instagram", icon: Instagram },
  { id: "facebook", label: "Facebook", icon: Facebook },
  { id: "linkedin", label: "LinkedIn", icon: Linkedin, note: "Text only (no image)" },
];

export default function PlatformPicker({ value, onChange, disabled }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset className="space-y-2">
      <legend className="font-body text-sm font-semibold mb-1">Post to</legend>
      <div className="flex flex-wrap gap-2">
        {SOCIAL_PLATFORMS.map(({ id, label, icon: Icon, note }) => (
          <label key={id} className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer min-h-[44px] ${value.includes(id) ? "border-primary bg-primary/5" : "border-border hover:bg-muted"}`}>
            <input type="checkbox" className="w-4 h-4" checked={value.includes(id)} disabled={disabled} onChange={() => toggle(id)} />
            <Icon className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-sm font-medium">{label}</span>
            {note && <span className="font-body text-xs text-muted-foreground">{note}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
