type PictureSlotProps = {
  /** What the picture will show, for example "Trap 1 photo". */
  label: string;
  /** Width in pixels. Leave it out to fill the space the slot is given. */
  width?: number;
  /** Width to height, for example "4 / 3". */
  ratio?: string;
};

/**
 * Placeholder where the product shows an uploaded photo or the company logo.
 * Replace with next/image once uploads exist.
 */
export function PictureSlot({
  label,
  width,
  ratio = "4 / 3",
}: PictureSlotProps) {
  return (
    <div
      className="picture-slot"
      style={{ width: width ?? "100%", aspectRatio: ratio }}
    >
      {label}
    </div>
  );
}
