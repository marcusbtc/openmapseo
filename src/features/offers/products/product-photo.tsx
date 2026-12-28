import { ImagePlus } from "lucide-react";

export function ProductPhoto({ photo, icon }: { photo: string | null | undefined; icon: number }) {
  if (!photo) return <ImagePlus size={icon} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- stored upload
  return <img src={photo} alt="" />;
}
