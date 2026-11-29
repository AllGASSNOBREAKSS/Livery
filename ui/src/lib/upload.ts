import { uploadFile, mediaUrl } from "@/lib/engine"
import { toast } from "sonner"
import type { Upload } from "@/store"

export const MIN_W = 1920, MIN_H = 1080
export const UPLOAD_RULES = "Images or videos, at least 1920×1080, landscape."

export const tooSmall = (w: number, h: number) => `Too small: ${w}×${h}. Use an image at least 1920×1080.`

/** Reads the real pixel size, rejects anything under 1920×1080, then uploads. The engine checks again. */
export function validateWallpaper(file: File): Promise<Upload | null> {
  return new Promise((resolve) => {
    const isVideo = file.type.startsWith("video/")
    if (!isVideo && !file.type.startsWith("image/")) {
      toast.error("This file type is not supported", { description: UPLOAD_RULES })
      return resolve(null)
    }
    const url = URL.createObjectURL(file)
    const done = async (w: number, h: number) => {
      URL.revokeObjectURL(url)
      if (w < MIN_W || h < MIN_H) {
        toast.error(tooSmall(w, h))
        return resolve(null)
      }
      if (h > w) {
        toast.error("Use a landscape image or video", { description: UPLOAD_RULES })
        return resolve(null)
      }
      try {
        const item = await uploadFile(file)
        toast.success(`${isVideo ? "Video" : "Image"} added`)
        resolve({ id: item.id, name: item.title, url: mediaUrl(`thumb:vault:${item.id}`), w, h, video: isVideo })
      } catch (e) { toast.error((e as Error).message); resolve(null) }
    }
    if (isVideo) {
      const v = document.createElement("video"); v.preload = "metadata"; v.src = url
      v.onloadedmetadata = () => void done(v.videoWidth, v.videoHeight)
      v.onerror = () => { URL.revokeObjectURL(url); toast.error("Could not read this video"); resolve(null) }
    } else {
      const img = new Image(); img.src = url
      img.onload = () => void done(img.naturalWidth, img.naturalHeight)
      img.onerror = () => { URL.revokeObjectURL(url); toast.error("Could not read this image"); resolve(null) }
    }
  })
}
