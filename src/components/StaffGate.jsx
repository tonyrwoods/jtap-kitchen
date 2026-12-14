import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { XCircle, LogIn } from "lucide-react";

// Client-side gate for the staff/POS consoles. Entity rules stay the real
// boundary; this keeps non-staff visitors out of the screens themselves.
// Signed out and signed in as a non-staff account are shown differently: the
// first needs a login, the second needs the right account, and a plain "Log In"
// button would bounce straight back for someone already signed in.
export default function StaffGate({ children }) {
  const [state, setState] = useState("checking");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");

  useEffect(() => {
    base44.auth.me()
      .then((user) => {
        if (!user) {
          setState("signed-out");
          return;
        }
        setEmail(user.email || "");
        setRole(user.role || "user");
        setState(user.role === "admin" || user.role === "staff" ? "allowed" : "denied");
      })
      .catch(() => setState("signed-out"));
  }, []);

  if (state === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (state === "allowed") return children;

  const signedOut = state === "signed-out";

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div className="text-center max-w-md">
        <XCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
        <h2 className="font-heading text-2xl font-bold mb-2">
          {signedOut ? "Sign In Required" : "Access Denied"}
        </h2>
        {signedOut ? (
          <p className="font-body text-muted-foreground mb-6">
            Staff access is required to view this page. Sign in with your staff or manager account.
          </p>
        ) : (
          <p className="font-body text-muted-foreground mb-6">
            This account doesn't have staff access.
            {email && (
              <>
                {" "}You're signed in as <span className="font-semibold text-foreground">{email}</span>
                {role ? ` (${role})` : ""}.
              </>
            )}{" "}
            Sign in with your staff account, or ask a manager to give this account access.
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => base44.auth.redirectToLogin(window.location.href)}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <LogIn className="w-4 h-4" />
            {signedOut ? "Log In" : "Switch account"}
          </button>
          {!signedOut && (
            <button
              onClick={() => base44.auth.logout(window.location.href)}
              className="px-6 py-2.5 border border-border rounded-full font-body text-sm hover:bg-muted transition-colors"
            >
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}