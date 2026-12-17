import { blend, gain } from '../filters/temporal.js'

// Track the unfiltered palm. Reusing display-smoothed coordinates for matching
// would put both predictions behind the hands as they cross.
export function updateAnchor(track, { center, scale }, timestamp) {
  const old = track.anchor
  const dt = old && (timestamp - old.time) / 1000
  // At high capture rates, localization noise can exceed one frame of motion.
  // Seed from the first displacement, then smooth just the predictor velocity.
  const weight = old?.hasMotion ? gain(timestamp - old.time, 30) : 1
  track.anchor = {
    time: timestamp, x: center.x, y: center.y, scale,
    hasMotion: Boolean(old),
    vx: dt ? blend(old.vx, (center.x - old.x) / dt, weight) : 0,
    vy: dt ? blend(old.vy, (center.y - old.y) / dt, weight) : 0,
  }
}

function cost(track, { hand, measurement }, timestamp, aspect) {
  const a = track.anchor
  const { center, scale } = measurement
  const elapsed = (timestamp - a.time) / 1000
  // Bound extrapolation through occlusion. A very short frame interval
  // paired with detector jitter must not send a prediction off the image.
  const lead = Math.min(elapsed, 2 * a.scale / Math.hypot(a.vx, a.vy * aspect))
  const residual = Math.hypot(center.x - a.x - lead * a.vx,
    (center.y - a.y - lead * a.vy) * aspect)
  const size = Math.sqrt(scale * a.scale)
  const resizing = Math.abs(Math.log(scale / a.scale))
  const conflict = track.handedness !== hand.handedness
  const radius = conflict ? size + 1.5 * elapsed : 2 * size + 4 * elapsed
  if (residual > radius || resizing > Math.log(2.5)) return Infinity
  // The label may flicker, so spatial continuity can outweigh it.
  return residual / size + 0.65 * resizing + (conflict ? 0.12 * hand.score : 0)
}

// At most two hands. Enumerate the small set of possible one-to-one matches,
// including missing detections. Never update an anchor from a prediction.
export function associate(tracks, observations, timestamp, aspect) {
  const uncertain = { pairs: [], ambiguous: true }
  if (observations.length === 2) {
    const [a, b] = observations.map(o => o.measurement)
    const separation = Math.hypot(a.center.x - b.center.x, (a.center.y - b.center.y) * aspect)
    if (separation < 0.2 * Math.min(a.scale, b.scale)) return uncertain
  }
  const alternatives = []
  function visit(index, pairs, remaining, sum) {
    const track = tracks[index]
    if (!track) {
      alternatives.push({ pairs, remaining, sum })
      return
    }
    visit(index + 1, pairs, remaining, sum)
    for (const observation of remaining) {
      const c = cost(track, observation, timestamp, aspect)
      if (Number.isFinite(c)) {
        visit(index + 1, [...pairs, { track, observation }],
          remaining.filter(item => item !== observation), sum + c)
      }
    }
  }
  visit(0, [], observations, 0)
  alternatives.sort((a, b) => b.pairs.length - a.pairs.length || a.sum - b.sum)
  const [best, runnerUp] = alternatives
  // Require spatial or size evidence. The label bonus alone cannot decide
  // a tie even when both handedness scores are maximal.
  if (runnerUp?.pairs.length === best.pairs.length &&
      runnerUp.sum - best.sum < 0.16 * best.pairs.length) {
    return uncertain
  }

  // Reserve a side while its owner may still be occluded. Never let a
  // mislabelled new detection overwrite an established track.
  const labels = best.remaining.map(o => o.hand.handedness)
  if (new Set(labels).size !== labels.length) return uncertain
  const pairs = [...best.pairs]
  for (const observation of best.remaining) {
    if (!tracks.some(t => t.handedness === observation.hand.handedness)) {
      pairs.push({ track: null, observation })
    }
  }
  return { pairs, ambiguous: false }
}
