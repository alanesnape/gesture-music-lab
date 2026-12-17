// Model from Google's Hand Landmarker (full, float16) model card.
// Both the local installer and the static Pages client verify this exact version.
export const model = Object.freeze({
  url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  file: '.gesture-models/hand_landmarker-float16-v1.task',
  sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
});

export async function verifyModel(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== model.sha256) throw new Error('Hand model integrity check failed');
  return bytes;
}
