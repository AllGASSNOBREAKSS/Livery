import { toast } from "sonner"
import type { Upload } from "@/store"

export const MIN_W = 2560, MIN_H = 1440, MAX_MB = 512

/** Reads real pixel size and rejects anything that would look soft on a dashboard. */
export function validateWallpaper(file: File): Promise<Upload | null> {
  return new Promise((resolve) => {
    if (file.size > MAX_MB * 1048576) {
      toast.error("File too large", { description: `Max ${MAX_MB} MB. This one is ${(file.size / 1048576).toFixed(0)} MB.` })
      return resolve(null)
    }
    const isVideo = file.type.startsWith("video/")
    if (!isVideo && !file.type.startsWith("image/")) {
      toast.error("Unsupported file", { description: "Use PNG, JPG, WebP, AVIF, GIF, MP4, WebM or MOV." })
      return resolve(null)
    }
    const url = URL.createObjectURL(file)
    const done = (w: number, h: number) => {
      const ratio = w / h
      if (w < MIN_W || h < MIN_H) {
        URL.revokeObjectURL(url)
        toast.error(`Too small: ${w}×${h}`, { description: `Upload at least ${MIN_W}×${MIN_H}. 3840×2160 (4K) or 7680×4320 (8K) look best.` })
        return resolve(null)
      }
      if (ratio < 1.5 || ratio > 3.6) {
        URL.revokeObjectURL(url)
        toast.error("Wrong shape", { description: `This is ${ratio.toFixed(2)}:1. Use landscape between 16:10 and 32:9, e.g. 3840×2160.` })
        return resolve(null)
      }
      toast.success(`${isVideo ? "Video" : "Image"} added · ${w}×${h}`, { description: "It's now in your library and in the corner panel." })
      resolve({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ""), url, w, h, video: isVideo })
    }
    if (isVideo) {
      const v = document.createElement("video"); v.preload = "metadata"; v.src = url
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight)
      v.onerror = () => { toast.error("Could not read this video"); resolve(null) }
    } else {
      const img = new Image(); img.src = url
      img.onload = () => done(img.naturalWidth, img.naturalHeight)
      img.onerror = () => { toast.error("Could not read this image"); resolve(null) }
    }
  })
}
