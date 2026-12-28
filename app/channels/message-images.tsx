import { type CSSProperties, useState } from "react";
import type { MessageImage } from "../../src/image.ts";
import type { Message } from "../../src/message.ts";
import { imagePath } from "../_lib/api.ts";
import { formatMoment } from "../_lib/time.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { ImageViewer } from "../_ui/image-viewer.tsx";
import { Name } from "../_ui/people.tsx";

/** The images of a message, each of which opens large. */
export function MessageImages({ message: { images, author, agent, createdAt } }: { message: Message }) {
  const [opened, setOpened] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <div className="post-images">
      {images.map((image, index) => (
        <Thumbnail
          key={image.id}
          image={image}
          label={images.length === 1 ? "Open the image" : `Open image ${index + 1} of ${images.length}`}
          open={() => setOpened(index)}
        />
      ))}
      {opened !== null && (
        <ImageViewer sources={images.map(({ id }) => imagePath(id))} start={opened} close={() => setOpened(null)}>
          <Avatar name={author} agent={agent} />
          <p>
            <strong>{agent ?? <Name of={author} />}</strong> <time className="quiet">{formatMoment(createdAt)}</time>
          </p>
        </ImageViewer>
      )}
    </div>
  );
}

function Thumbnail({ image: { id, width, height }, label, open }: { image: MessageImage; label: string; open: () => void }) {
  const [hasFailed, setHasFailed] = useState(false);
  const size = { "--ratio": width / height, "--width": `${width}px` } as CSSProperties;
  return (
    <button type="button" className="post-image" data-menu-area style={size} aria-label={label} onClick={open}>
      {hasFailed ? (
        <span className="quiet">This image didn’t load</span>
      ) : (
        <img src={imagePath(id)} alt="" loading="lazy" onError={() => setHasFailed(true)} />
      )}
    </button>
  );
}
