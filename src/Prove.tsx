import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const LATER = "Close it and come back, then. The bill will be at the front desk.";

/** "Closing this tab won't help." And here's how to check. */
export function Prove({ run }: { run: Id<"runs"> }) {
  const key = useQuery(api.bells.key, {});
  const hang = useMutation(api.bells.hang);
  const [state, setState] = useState<"idle" | "busy" | "armed" | "no">("idle");

  async function prove() {
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("no");
      await navigator.serviceWorker.register("/sw.js");
      const { pushManager } = await navigator.serviceWorker.ready;
      const subscription =
        (await pushManager.getSubscription()) ??
        (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key! }));
      const { endpoint, keys } = subscription.toJSON();
      const hung = await hang({ run, endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth });
      setState(hung ? "armed" : "no");
    } catch {
      // Private windows and some phones say no at various points. The front desk always works.
      setState("no");
    }
  }

  return (
    <p className="prove" role="status">
      {state === "armed" ? <b>Good. Now close this tab.</b>
        : state === "no" ? LATER
        : <>
            Closing this tab won't help.{" "}
            {key && supported() && Notification.permission !== "denied" && (
              <button className="textlink" disabled={state === "busy"} onClick={prove}>{state === "busy" ? "Asking your browser…" : "Prove it"}</button>
            )}
          </>}
    </p>
  );
}
