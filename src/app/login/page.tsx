"use client";

import { Badge, Button, Card } from "@/components/ui/primitives";
import { getClientEnvStatus } from "@/lib/env";
import { loginOperator } from "@/lib/firebase";
import { setOperatorUser } from "@/lib/store";
import { Lock, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const { firebaseConfigured } = getClientEnvStatus();
  const [email, setEmail] = useState("operator@railpulse.ai");
  const [password, setPassword] = useState("delhi-metro-ops");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await loginOperator(email, password);
      setOperatorUser(user);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccess = () => {
    setOperatorUser({
      email: "demo.operator@railpulse.ai",
      name: "Demo Control Operator",
      mode: "demo",
    });
    router.push("/");
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-12">
      <Card className="p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-text-primary" aria-hidden="true" />
            <h1 className="text-xl font-bold">Operator Sign In</h1>
          </div>
          <Badge variant={firebaseConfigured ? "success" : "secondary"}>
            {firebaseConfigured ? "Firebase Auth" : "Simulated Auth"}
          </Badge>
        </div>
        <p className="mt-2 text-xs text-text-secondary">
          Control Room access is restricted to authorized Delhi Metro operators.
        </p>

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary" htmlFor="op-email">
              Operator Email
            </label>
            <input
              id="op-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary" htmlFor="op-password">
              Password
            </label>
            <input
              id="op-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-xs text-[var(--status-critical-fg)]"
            >
              {error}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Signing in..." : "Sign In to Control Room"}
          </Button>
        </form>

        <div className="mt-4 border-t border-border-subtle pt-4">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={handleDemoAccess}
          >
            <ShieldCheck className="h-4 w-4 text-status-safe" aria-hidden="true" />
            Instant Demo Operator Access
          </Button>
        </div>
      </Card>
    </div>
  );
}
