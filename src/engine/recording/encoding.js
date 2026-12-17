// Try broadly playable combinations first. Support probes can be optimistic,
// and some browsers only accept their own default set of options.
const VIDEO = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/mp4', 'video/webm'];
const AUDIO = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

export function encode(stream, video) {
  const options = {audioBitsPerSecond: 192000};
  if (video) options.videoBitsPerSecond = 4_000_000;
  for (const mimeType of video ? VIDEO : AUDIO) {
    if (!MediaRecorder.isTypeSupported?.(mimeType)) continue;
    try {
      const recorder = new MediaRecorder(stream, {...options, mimeType});
      recorder.start(1000);
      return recorder;
    } catch (error) {
      if (error.name !== 'NotSupportedError') throw error;
    }
  }
  const recorder = new MediaRecorder(stream);
  recorder.start(1000);
  return recorder;
}

export function assemble(chunks, recorder, mode) {
  if (!chunks.length) throw new DOMException('No media was captured. Try a longer take.', 'NotReadableError');
  // Some engines reset recorder.mimeType when the encoder becomes inactive.
  const mimeType = chunks.find(chunk => chunk.type)?.type || recorder.mimeType;
  const type = mimeType?.split(';')[0].trim().toLowerCase();
  const extension = {
    'video/webm': 'webm', 'audio/webm': 'webm',
    'video/mp4': mode === 'audio' ? 'm4a' : 'mp4', 'audio/mp4': 'm4a',
    'audio/ogg': 'ogg', 'audio/wav': 'wav', 'video/ogg': 'ogv'
  }[type];
  if (!extension) throw new DOMException('Unknown recording format.', 'NotSupportedError');
  return {blob: new Blob(chunks, {type: mimeType}), mimeType, extension};
}
