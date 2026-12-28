import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../_ui/icon.tsx";

type Props = { use: (photo: File) => void; close: () => void };

/** Takes a photo with a computer's camera, which is on only while this is open. */
export function CameraBox({ use, close }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "refused">("starting");

  useEffect(() => {
    dialog.current!.showModal();
    let stream: MediaStream | null = null;
    let isClosed = false;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(
      (started) => {
        stream = started;
        // The person can close the box while the browser still asks them.
        if (isClosed) return stop();
        video.current!.srcObject = started;
      },
      () => setState("refused"),
    );
    return () => {
      isClosed = true;
      stop();
    };
  }, []);

  function take() {
    const { videoWidth, videoHeight } = video.current!;
    const canvas = document.createElement("canvas");
    canvas.width = videoWidth;
    canvas.height = videoHeight;
    canvas.getContext("2d")!.drawImage(video.current!, 0, 0);
    canvas.toBlob((photo) => {
      if (photo) use(new File([photo], "photo.png", { type: photo.type }));
      dialog.current?.close();
    });
  }

  return (
    <dialog
      ref={dialog}
      className="settings camera"
      aria-labelledby={titleId}
      onClose={close}
      // In a thread, Escape would also close the thread.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="pane-header">
        <h2 id={titleId}>Take a photo</h2>
        <button type="button" className="icon-button pane-end" aria-label="Close" onClick={() => dialog.current!.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div className="camera-body">
        {state === "refused" ? (
          <p role="alert">Shed can’t use the camera. Allow it for this site in your browser, then try again.</p>
        ) : (
          <video ref={video} autoPlay muted playsInline aria-label="What the camera sees" onPlaying={() => setState("on")} />
        )}
        <div className="picture-actions">
          <button type="button" className="button" onClick={() => dialog.current!.close()}>
            Cancel
          </button>
          <button type="button" className="button primary" disabled={state !== "on"} onClick={take}>
            Take photo
          </button>
        </div>
      </div>
    </dialog>
  );
}
