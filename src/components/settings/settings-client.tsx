"use client";

import { useState } from "react";
import { ConnectInstance } from "./connect-instance";
import { ConnectionList, type ConnectionView } from "./connection-list";

export function SettingsClient({ connections, workConnectionId, oauthEnabled }: {
  connections: ConnectionView[]; workConnectionId: string | null; oauthEnabled: boolean;
}) {
  const [prefill, setPrefill] = useState<{ subdomain: string; email: string } | undefined>();
  const [version, setVersion] = useState(0);
  return (
    <div className="space-y-6">
      <ConnectionList
        connections={connections}
        workConnectionId={workConnectionId}
        onUpdateToken={(c) => {
          setPrefill({ subdomain: c.subdomain, email: c.zendeskEmail ?? "" });
          setVersion((v) => v + 1);
        }}
      />
      <div className="border-t border-line pt-6">
        <ConnectInstance key={version} oauthEnabled={oauthEnabled} prefill={prefill} />
      </div>
    </div>
  );
}
