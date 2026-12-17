import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldAlert, LogIn } from "lucide-react";

// Client-side gate for admin-only screens. Entity rules stay the real boundary;
// this keeps non-admin visitors out of the screen itself.
export default function AdminGate({ children }) {
  const [state, setState] = useState("checking");
  const [email, setEmail] = useState("");

  useEffect(() => {
    base44.auth
      .me()
      .then((user) => {
        if (!user) {
          setState("signed-out");
          return;
        }
        setEmail(user.email || "");
        setState(user.role === "admin" ? "allowed" : "denied");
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
        <ShieldAlert className="w-12 h-12 text-destructive mx-auto mb-4" />
        <h2 className="font-heading text-2xl font-bold mb-2">
          {signedOut ? "Sign In Required" : "Admin Access Only"}
        </h2>
        {signedOut ? (
          <p className="font-body text-muted-foreground mb-6">
            The support inbox is for administrators. Sign in with your admin account to continue.
          </p>
        ) : (
          <p className="font-body text-muted-foreground mb-6">
            This account does not have admin access.
            {email ? (
              <>
                {" "}
                You are signed in as <span className="font-semibold text-foreground">{email}</span>.
              </>
            ) : null}{" "}
            Sign in with an admin account to view the support inbox.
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