export function cover(width, height, video) {
  if (!video?.videoWidth || !video.videoHeight) return { width, height }
  const k = Math.max(width / video.videoWidth, height / video.videoHeight)
  return { width: video.videoWidth * k, height: video.videoHeight * k }
}

/** Maps normalized sensor points to CSS pixels, including center crop. */
export function createProjection(width, height, mirror = true, video = null) {
  const box = cover(width, height, video)
  return ({ x, y }) => ({
    x: width / 2 + (x - .5) * box.width * (mirror ? -1 : 1),
    y: height / 2 + (y - .5) * box.height,
  })
}
