"use client";

import { Button, Card, Skeleton } from "@/components/ui/primitives";
import { setOperatorUser, useMetroZustand, useSimulatorLifecycle } from "@/lib/store";
import { Lock, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";

const ControlRoomView = dynamic(
  () => import("@/components/ControlRoomView").then((m) => m.ControlRoomView),
  { ssr: false, loading: () => <Skeleton className="h-[680px] w-full" /> }
);

export default function ControlRoomPage() {
  useSimulatorLifecycle();
  const operatorUser = useMetroZustand((s) => s.operatorUser);

  if (!operatorUser) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <Card className="p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-strong bg-bg-raised text-text-primary">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold">Operator Authentication Required</h1>
          <p className="text-sm text-text-secondary">
            Sign in to access the Delhi Metro live control room, alert actions, scenario simulator, and multi-agent console.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Button
              onClick={() =>
                setOperatorUser({
                  email: "demo.operator@railpulse.ai",
                  name: "Demo Control Operator",
                  mode: "demo",
                })
              }
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Enter as Demo Operator
            </Button>
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-lg border border-btn-secondary-border bg-btn-secondary-bg px-4 text-sm font-medium text-btn-secondary-fg hover:bg-btn-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              Firebase Operator Login
            </Link>
            <Link
              href="/passenger"
              className="inline-flex h-10 items-center px-2 text-sm font-medium text-link-fg underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              Open Public Passenger App →
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <ControlRoomView />;
}
