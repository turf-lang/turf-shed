import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { IMAGE_TYPES } from "../_lib/images.ts";
import { FloatingMenu } from "../_ui/floating-menu.tsx";
import { Icon, type IconName } from "../_ui/icon.tsx";
import { CameraBox } from "./camera-box.tsx";

const isTouch = () => matchMedia("(pointer: coarse)").matches;

/** Offers to choose images, or to take a photo where there is a camera. */
export function ImageButton({ add }: { add: (files: File[]) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);
  const hasCamera = useHasCamera();
  const button = useRef<HTMLButtonElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  function onChange({ target }: ChangeEvent<HTMLInputElement>) {
    add([...target.files!]);
    // Otherwise choosing the same file again would change nothing.
    target.value = "";
  }

  function takePhoto() {
    if (isTouch()) camera.current!.click();
    else setIsTakingPhoto(true);
  }

  const item = (icon: IconName, label: string, run: () => void) => (
    <button
      type="button"
      className="menu-item"
      role="menuitem"
      tabIndex={-1}
      onClick={() => {
        setIsOpen(false);
        run();
      }}
      onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
    >
      <Icon name={icon} />
      {label}
    </button>
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        className="icon-button composer-image"
        aria-label="Add an image"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <Icon name="image" />
      </button>
      <input ref={files} type="file" accept={IMAGE_TYPES} multiple hidden onChange={onChange} />
      <input ref={camera} type="file" accept={IMAGE_TYPES} capture="environment" hidden onChange={onChange} />
      {isOpen && (
        <FloatingMenu anchor={button} label="Add an image" className="image-menu" close={() => setIsOpen(false)}>
          {item("folder", "Choose images", () => files.current!.click())}
          {hasCamera && item("camera", "Take a photo", takePhoto)}
        </FloatingMenu>
      )}
      {isTakingPhoto && <CameraBox use={(photo) => add([photo])} close={() => setIsTakingPhoto(false)} />}
    </>
  );
}

function useHasCamera(): boolean {
  const [hasCamera, setHasCamera] = useState(false);
  useEffect(() => {
    if (isTouch()) return setHasCamera(true);
    // Browsers offer this only on a secure address. Asking for the list needs no permission.
    navigator.mediaDevices?.enumerateDevices().then(
      (devices) => setHasCamera(devices.some(({ kind }) => kind === "videoinput")),
      () => {},
    );
  }, []);
  return hasCamera;
}
