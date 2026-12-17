// Draw in palm-local coordinates. The neutral silhouette is the performer's
// right palm in a mirrored preview. All sizes below are relative to that palm.
const tau = Math.PI * 2
const cream = '#fff4d6'
const gold = '#ffd484'
const mix = (a, b, t) => a + (b - a) * t
const ease = n => {
  const t = Math.min(1, Math.max(0, n))
  return t * t * (3 - 2 * t)
}

function arc(ctx, x, y, r, color, width, fraction = 1) {
  ctx.beginPath()
  ctx.arc(x, y, r, -tau / 4, tau * (fraction - 0.25))
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

function arrow(ctx, x, y, angle, length) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(-length, 0)
  ctx.lineTo(0, 0)
  ctx.moveTo(-5, -4)
  ctx.lineTo(0, 0)
  ctx.lineTo(-5, 4)
  ctx.lineWidth = 1.7
  ctx.strokeStyle = gold
  ctx.stroke()
  ctx.restore()
}

// Cubic control points for the extended, pinched and curled positions.
// Keep the joint next to the palm stationary while bending the fingertip.
function palm(ctx, pinch, curl) {
  function bend(open, closed, t = curl) {
    ctx.bezierCurveTo(...open.map((v, i) => mix(v, closed[i], t)))
  }
  const wash = ctx.createLinearGradient(0, -154, 0, 80)
  wash.addColorStop(0, 'rgba(255,250,221,.40)')
  wash.addColorStop(.52, 'rgba(255,218,147,.19)')
  wash.addColorStop(.82, 'rgba(255,236,209,.13)')
  wash.addColorStop(1, 'rgba(255,247,230,0)')
  const edge = ctx.createLinearGradient(0, 25, 0, 80)
  edge.addColorStop(0, 'rgba(255,245,216,.92)')
  edge.addColorStop(1, 'rgba(255,235,205,0)')
  ctx.beginPath()
  ctx.moveTo(-32, 79)
  bend([-31,48,-45,41,-58,20], [-31,48,-48,39,-51,17])
  if (pinch) {
    bend([-67,6,-72,-4,-92,-19], [-67,6,-87,-20,-94,-45], pinch)
    bend([-109,-34,-90,-44,-76,-34], [-99,-65,-80,-65,-76,-51], pinch)
    bend([-66,-28,-58,-16,-50,-18], [-71,-33,-59,-15,-50,-18], pinch)
    bend([-43,-21,-54,-89,-55,-111], [-41,-21,-48,-87,-77,-63], pinch)
    bend([-56,-130,-35,-133,-33,-115], [-87,-51,-103,-65,-91,-78], pinch)
    bend([-31,-89,-28,-39,-23,-40], [-60,-111,-36,-77,-23,-40], pinch)
  } else {
    bend([-67,6,-72,-4,-92,-19], [-55,6,-62,-10,-58,-26])
    bend([-109,-34,-90,-44,-76,-34], [-57,-31,-55,-34,-51,-36])
    bend([-66,-28,-58,-16,-50,-18], [-50,-36,-50,-38,-50,-42])
    bend([-43,-21,-54,-89,-55,-111], [-50,-45,-50,-49,-49,-51])
    bend([-56,-130,-35,-133,-33,-115], [-47,-65,-27,-65,-25,-53])
    bend([-31,-89,-28,-39,-23,-40], [-25,-49,-24,-45,-24,-41])
  }
  bend([-20,-42,-23,-95,-20,-139], [-24,-46,-24,-51,-23,-56])
  bend([-19,-156,1,-158,2,-139], [-22,-70,-3,-70,0,-56])
  bend([3,-114,-4,-42,1,-42], [1,-51,1,-46,1,-42])
  bend([5,-42,10,-99,15,-124], [1,-47,2,-52,3,-54])
  bend([18,-141,38,-135,36,-119], [6,-65,24,-62,25,-50])
  bend([33,-88,21,-37,26,-35], [26,-46,26,-42,26,-38])
  bend([30,-34,46,-82,53,-94], [26,-40,27,-44,28,-46])
  bend([61,-108,76,-97,71,-82], [33,-56,49,-53,49,-40])
  bend([67,-67,55,-40,51,-18], [49,-33,50,-26,50,-18])
  ctx.bezierCurveTo(48, 37, 29, 33, 30, 79)
  ctx.fillStyle = wash
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 1.75
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-41, -8)
  ctx.bezierCurveTo(-25, -3, -17, 8, -15, 30)
  ctx.moveTo(-31, 0)
  ctx.quadraticCurveTo(0, -15, 30, -8)
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(255,243,212,.48)'
  ctx.stroke()
  if (curl > 0.2) {
    ctx.save()
    ctx.globalAlpha = ease((curl - .2) / .8)
    ctx.beginPath()
    for (const [x, y] of [[-24,-42],[1,-42],[26,-38],[49,-35]]) {
      ctx.moveTo(x, y)
      ctx.bezierCurveTo(x + 1, y + 39, x - 23, y + 39, x - 23, y + 6)
    }
    ctx.strokeStyle = cream
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-55, -28)
    ctx.bezierCurveTo(-46, -36, -28, -30, -9, -32)
    ctx.bezierCurveTo(9, -36, 12, -17, -13, -13)
    ctx.quadraticCurveTo(-26, -11, -35, -7)
    ctx.fillStyle = 'rgba(175,132,71,.48)'
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
}

const extended = [[-92,-26],[-45,-116],[-9,-142],[26,-126],[62,-93]]
const curled = [[-8,-23],[-37,-47],[-12,-51],[14,-46],[38,-39]]

function cue(ctx, gesture, finger, match, phase, reducedMotion) {
  const pinch = gesture === 'pinch'
  const [x, y] = pinch ? [-86,-60] : (gesture === 'fist' ? curled : extended)[finger]
  const radius = pinch ? 19 : 16
  const halo = ctx.createRadialGradient(x, y, 0, x, y, 43)
  halo.addColorStop(0, 'rgba(255,219,148,.42)')
  halo.addColorStop(1, 'rgba(255,212,132,0)')
  ctx.fillStyle = halo
  ctx.fillRect(x - 43, y - 43, 86, 86)
  arc(ctx, x, y, radius, 'rgba(255,237,209,.62)', 1.15)
  if (match > 0) arc(ctx, x, y, radius, gold, 3, match)
  if (!reducedMotion) {
    arc(ctx, x, y, radius + 4 + 9 * (1 - phase), 'rgba(255,230,171,.64)', 1, phase)
  }
  if (pinch) {
    arrow(ctx, x, y - 26, tau / 4, 13)
    arrow(ctx, x, y + 26, -tau / 4, 13)
  } else {
    const direction = gesture === 'fist' ? 1 : -1
    arrow(ctx, x, y - direction * 24, direction * tau / 4, 15)
  }
}

/** Only the transparent performer overlay belongs here, never the recording canvas. */
export function drawGuide(canvas, state, { reducedMotion = false, mirror = true } = {}) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, width, height)
  if (!state?.active || !state.step || state.mode === 'Freestyle' || !width || !height) return
  const { beat, target, center, step, match, focusFinger } = state
  const scale = Math.min(width / 430, height / 492)
  const x = (mirror ? 1 - target.x : target.x) * width
  const y = target.y * height
  const phase = beat % 1
  // Demonstrate the release before the next attack. The focus ring stays
  // fixed on the destination so the player can anticipate fingertip contact.
  const untilNext = state.selfPaced ? (2 - beat % 2) : (1 - state.stepProgress) * step.beats
  const reset = reducedMotion ? 0 : ease((.88 - untilNext) / .32) * ease(untilNext / .46)
  const gesture = step.gesture
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.lineJoin = ctx.lineCap = 'round'
  if (center && Math.hypot(center.x - target.x, center.y - target.y) > .18) {
    const theta = Math.atan2((center.y - target.y) * height, (center.x - target.x) * width * (mirror ? -1 : 1))
    arrow(ctx, Math.cos(theta) * 19, Math.sin(theta) * 19, theta + Math.PI, 18)
  }
  ctx.scale(mirror !== state.leftHanded ? 1 : -1, 1)
  if (state.mode === 'Guided') {
    const pinch = gesture === 'pinch' ? 1 - reset * .96 : 0
    const curl = gesture === 'fist' ? 1 - reset : gesture === 'openPalm' ? reset * .65 : 0
    palm(ctx, pinch, curl)
    arc(ctx, 0, 0, 7, 'rgba(255,244,214,.82)', 1)
    arc(ctx, 0, 0, 1.4, cream, 2)
  }
  cue(ctx, gesture, focusFinger, match, phase, reducedMotion)
  ctx.restore()
}
