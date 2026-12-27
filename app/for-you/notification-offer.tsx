import { useState } from "react";
import type { DeviceView } from "../_lib/device.ts";
import { device } from "../_lib/use-device.ts";
import { savePreferences } from "../_lib/use-preferences.ts";
import { Icon } from "../_ui/icon.tsx";

/** Whether this device could be notified and is not. One where the browser blocks it would only be refused. */
export function canOffer(view: DeviceView): boolean {
  return view.status === "home-screen" || (view.status === "ready" && !view.isOn && Notification.permission !== "denied");
}

/** Shown until the member chooses on this device. */
export function NotificationOffer({ view, openSettings }: { view: DeviceView; openSettings: () => void }) {
  const [isAccepted, setIsAccepted] = useState(false);
  if (!isAccepted && !canOffer(view)) return null;
  const isOn = view.status === "ready" && view.isOn;
  const problem = view.status === "ready" ? view.problem : null;

  function accept() {
    if (view.status === "home-screen") return openSettings();
    setIsAccepted(true);
    void device.turnOn();
  }

  return (
    <section className="stack" aria-label="Notifications">
      <div className="offer">
        <div role="status">
          <strong>{isOn ? "Notifications are on" : "Hear about these while Shed is closed"}</strong>
          {isOn && !problem ? (
            <p className="told">
              <Icon name="check" />
              {view.test === "failed" ? "The test didn’t go out. Try another in the settings." : "A test is on its way"}
            </p>
          ) : (
            <p className={problem ? "problem" : "quiet"}>
              {problem ?? "Shed can notify this device. It shows who and where, never the text."}
            </p>
          )}
        </div>
        {!isOn && (
          <div className="offer-actions">
            <button className="button" onClick={() => savePreferences({ hidesOffer: true })}>
              Not now
            </button>
            <button className="button primary" onClick={accept}>
              {view.status === "home-screen" ? "Show me how" : "Turn on"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
