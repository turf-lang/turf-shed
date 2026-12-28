export const IMAGE_LIMIT = 4;
/** The longest side, in pixels. */
export const IMAGE_SIDE = 2_000;
export const IMAGE_BYTES = 1024 * 1024;

/** An image that is part of a message, with the size it is shown at before it has loaded. */
export type MessageImage = { id: string; width: number; height: number };
