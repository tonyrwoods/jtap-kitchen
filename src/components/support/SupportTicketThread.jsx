import { formatWhen } from "./supportConstants";

// Conversation thread shared by the customer portal and the admin inbox.
export default function SupportTicketThread({ messages = [] }) {
  if (!messages.length) {
    return <p className="font-body text-sm text-muted-foreground">No messages yet.</p>;
  }

  return (
    <div className="space-y-3">
      {messages.map((msg, index) => {
        const isSupport = msg.author === "support";
        return (
          <div key={index} className={`flex ${isSupport ? "justify-start" : "justify-end"}`}>
            <div
              className={`max-w-[88%] rounded-2xl px-4 py-3 border ${
                isSupport ? "bg-secondary border-border" : "bg-primary/10 border-primary/20"
              }`}
            >
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-body text-xs font-semibold text-foreground">
                  {isSupport ? msg.author_name || "JTAP Kitchen Support" : msg.author_name || "Customer"}
                </span>
                <span className="font-body text-[11px] text-muted-foreground">{formatWhen(msg.at)}</span>
              </div>
              <p className="font-body text-sm text-foreground whitespace-pre-wrap break-words">{msg.body}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}