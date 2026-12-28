import { useState } from "react";
import type { WaitingImage } from "../_lib/images.ts";
import { Icon } from "../_ui/icon.tsx";
import { ImageViewer } from "../_ui/image-viewer.tsx";

/** The images of a message that was not sent yet. Each opens large, and has a cross that takes it out. */
export function WaitingImages({ images, remove }: { images: WaitingImage[]; remove: (id: string) => void }) {
  const [opened, setOpened] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <>
      <ul className="waiting-images" aria-label="Images to send">
        {images.map(({ id, name, source, isReady }, index) => (
          <li key={id} data-busy={!isReady || undefined}>
            <button type="button" className="waiting-image" aria-label={`Look at ${name}`} onClick={() => setOpened(index)}>
              <img src={source} alt="" />
            </button>
            <button type="button" className="waiting-remove" aria-label={`Remove ${name}`} onClick={() => remove(id)}>
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
      {opened !== null && (
        <ImageViewer sources={images.map(({ source }) => source)} start={opened} close={() => setOpened(null)}>
          <p>
            <strong>{images.length === 1 ? images[0]!.name : `${images.length} images`}</strong>{" "}
            <span className="quiet">not sent yet</span>
          </p>
        </ImageViewer>
      )}
    </>
  );
}
