import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import toJpeg from "@/lib/toJpeg";

const MAX_BYTES = 8 * 1024 * 1024;

export default function SocialImagePicker({ imageUrl, ratioWarning, onUploaded, onRatio }) {
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return toast.error("Use a PNG, JPG or WebP image");
    if (file.size > MAX_BYTES) return toast.error("Image is larger than 8 MB");
    setUploading(true);
    try {
      const jpg = await toJpeg(file);
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file: jpg });
      onUploaded(file_url);
    } catch (err) {
      toast.error("Upload failed: " + (err.message || "unknown error"));
    }
    setUploading(false);
  };

  return (
    <div className="space-y-2">
      <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border rounded-xl p-4 cursor-pointer hover:bg-muted min-h-[180px]">
        {uploading ? (
          <span className="inline-flex items-center gap-2 font-body text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</span>
        ) : imageUrl ? (
          <img src={imageUrl} alt="Post image preview" onLoad={(e) => onRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} className="max-h-72 rounded-lg object-contain" />
        ) : (
          <span className="inline-flex items-center gap-2 font-body text-sm text-muted-foreground"><ImagePlus className="w-5 h-5" /> Upload image (PNG or JPG, up to 8 MB)</span>
        )}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handleFile} disabled={uploading} />
      </label>
      {imageUrl && !uploading && <p className="font-body text-xs text-muted-foreground">Click the image to replace it.</p>}
      {ratioWarning && <p className="font-body text-xs text-destructive">{ratioWarning}</p>}
    </div>
  );
}
