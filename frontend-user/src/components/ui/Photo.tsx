import Image from "next/image";

/** The address of an uploaded file. The API checks who may open it. */
export const fileUrl = (id: string) => `/api/v1/files/${id}`;

type PhotoProps = {
  fileId: string;
  /** What the picture shows. */
  alt: string;
  width?: number;
  height?: number;
};

/** An uploaded picture. Opens in full in a new tab. */
export function Photo({ fileId, alt, width = 120, height = 90 }: PhotoProps) {
  return (
    <a href={fileUrl(fileId)} target="_blank" rel="noreferrer">
      {/* Private pictures: the image service of Next.js has no login. */}
      <Image
        className="picture"
        src={fileUrl(fileId)}
        alt={alt}
        width={width}
        height={height}
        style={{ width, height }}
        unoptimized
      />
    </a>
  );
}
