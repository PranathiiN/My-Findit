import { ImageOff, PackageSearch } from "lucide-react";
import { useState } from "react";
import { fileUrl } from "../../services/api";

export function ItemImage({ id, alt, className = "h-40 w-full" }: { id?: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!id || failed) {
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-slate-50 to-primary-50 text-ink-soft ${className}`} role="img" aria-label={`${alt} – no photo`}>
        {failed ? <ImageOff className="h-8 w-8" /> : <PackageSearch className="h-9 w-9" />}
      </div>
    );
  }
  return <img src={fileUrl(id)} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}
