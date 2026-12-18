import { drawTiles } from "./ghost.js"
import { createGestureEngine } from '../../src/engine/index.js'
import { model } from '../../src/engine/tracking/model.js'
import { VisualEngine, createProjection } from '../../src/engine/visual/index.js'
import { createPlayer } from './player.js'
import { bindFreePads, createControls } from './controls.js'
import { noteName } from './preferences.js'

// Static Pages has no node_modules. Only a successful, requested camera
// session reaches these downloads. The model digest is enforced by the SDK adapter.
const sdk = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35'
export const assets = Object.freeze({ module: sdk + '/vision_bundle.mjs', wasm: sdk + '/wasm', model: model.url })

const displayKey = 'gestureMusicLab.displayMode'
function text(node, value) {
  if (node.textContent !== value) node.textContent = value
}

export function mountLive({ station, signal, guide, score, rate, theme, freePlay = false }) {
  const $ = id => station.querySelector('#' + id)
  const stage = $('stage'), video = $('webcam'), canvas = $('overlay')
  const visual = new VisualEngine(canvas)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const bpm = freePlay ? null : (score().bpm || 100) * rate
  let hands = [], selection, raf, lastDraw = -Infinity, fps = 0
  const buttons = [...station.querySelectorAll('[data-mode]')]
  const bars = [...station.querySelectorAll('.vol-bar')]
  const stepFor = slot => score().steps.find(s => s.slot === slot)
  const live = () => stage.dataset.camera === 'live'
  const cameraOn = () => live() || stage.dataset.camera === 'requesting'
  const background = () => live() && stage.dataset.mode === 'camera' ? video : null

  function alert(message) {
    $('startupStatus').hidden = !message
    text($('startupStatus'), message)
  }
  function label(id, name, on) {
    const button = $(id)
    text(button.querySelector('span'), name)
    button.setAttribute('aria-pressed', String(on))
  }

  function notifySession() {
    if (signal.aborted) return
    stage.dataset.audio=player.ready() ? 'running' : 'off'
    document.dispatchEvent(new CustomEvent('gesturelab:session',{detail:{
      camera:stage.dataset.camera,audio:stage.dataset.audio
    }}))
  }
  let levelOffset=0, filterDepth=1
  const player = createPlayer({ signal, tone: $('toneSelect').value, bpm,
    onAudio(on) {
      if(signal.aborted)return
      label('audioToggle', on ? 'Mute audio' : 'Enable audio', on)
      sessionLabel()
      notifySession()
    }, onError: alert,
  })
  function sessionLabel() {
    const name = live() ? (player.ready() ? 'Stop session' : 'Start audio') :
      cameraOn() ? 'Cancel' : player.ready() ? 'Start camera' : 'Start camera & audio'
    label('sessionToggle', name, live() && player.ready())
  }
  function pattern() { player.pattern(score().steps) }

  const controls = createControls({
    slots: () => score().steps[0].slots,
    control(event) {
      if(event.name==='volume') event={...event,value:Math.max(.05,Math.min(1,event.value+levelOffset))}
      if(event.name==='cutoff') event={...event,value:14000+(event.value-14000)*filterDepth}
      if (event.name === 'cutoff') text($('distortionDisplay'), Math.round(event.value) + ' Hz')
      player.control(event)
    },
    pattern: freePlay ? null : pattern, release: player.release,
    observe(observed, slot, time) {
      const left = observed.find(hand => hand.handedness === 'Left')
      const right = observed.find(hand => hand.handedness === 'Right')
      selection = left ? { slot, x: 1-left.center.x, y: left.center.y } : null
      const choice = stepFor(slot)
      text($('leftHandStatus'), choice?.chord || (left ? 'Moving' : '—'))
      text($('rightHandStatus'), right ? right.gestures.pinch ? 'Pinching' : 'Open' : '—')
      const prompt = !player.ready() ? 'Enable audio to play' : !choice ? 'Move your left palm over a chord' :
        !right ? 'Show your right hand' : choice.chord + (right.gestures.pinch ? ' · Release to reset' : ' · Pinch to play')
      $('stagePrompt').hidden = guide.mode !== 'free'
      text($('stagePrompt'), prompt)
      guide.observe({ time, hands: observed, slot, played:player.gesture })
    },
    trigger(slot, action, time) {
      const step = stepFor(slot)
      if (!player.strike(step, action)) return false
      guide.strike({ time, id: action.id, notes: step.notes, slot,
        source: 'gesture', gesture: 'pinch', phase: 'start', handedness: 'Right', muted: false })
      return true
    },
  })

  function clearHands() {
    hands = []
    controls.reset()
    player.neutral()
    text($('distortionDisplay'), '—')
    visual.reset()
  }
  function stateChanged({ state, reason }) {
    if (signal.aborted) return
    const running = state === 'running'
    const pending = ['requesting','loading'].includes(state)
    stage.dataset.camera = running ? 'live' : pending ? 'requesting' : state==='error' ? 'error' : 'off'
    stage.dataset.trackingReady = String(running)
    if (!running) clearHands()
    label('cameraToggle', running ? 'Stop camera' : pending ? 'Cancel' : 'Enable camera', running)
    sessionLabel()
    text($('trackingStatus'), running ? 'Ready' : '')
    if (pending) {
      $('stagePrompt').hidden = false
      text($('stagePrompt'), state === 'requesting' ? 'Waiting for camera permission…' : 'Loading hand tracking…')
    } else if (running) {
      $('stagePrompt').hidden = true
    }
    const messages = {
      'permission-denied': 'Camera access was blocked.',
      'model-unavailable': 'Couldn’t load hand tracking. Check your connection.',
      'insecure-context': 'Camera access needs HTTPS or localhost.',
      'tracking-failed': 'Tracking stopped.',
    }
    alert(state === 'error' ? (messages[reason] || 'Camera unavailable.') + ' You can still play the chord pads.' : '')
    if(!running) $('stagePrompt').hidden=!pending
    notifySession()
  }

  const camera = createGestureEngine({
    video, tracking: { assets }, onState: stateChanged,
    onStats: stats => { fps = Math.round(stats.fps) },
    onListenerError(error) { console.error('Performance input failed', error) },
  })
  camera.subscribe(event => {
    if (signal.aborted) return
    if (event.type === 'frame') {
      hands = event.ambiguous ? [] : event.hands
      // Use the same visible crop as VisualEngine. Keep original landmarks
      // in sensor space for drawing, including on narrow portrait displays.
      const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1
      const project = createProjection(w, h, false, background())
      event = { ...event, hands: hands.map(hand => {
        const p = project(hand.center)
        return { ...hand, center: { x: p.x / w, y: p.y / h } }
      }) }
      text($('trackingStatus'), `${hands.length}/2 hands · ${fps} fps`)
    }
    controls.handle(event)
  })

  function toggleCamera() {
    if (cameraOn()) camera.stop()
    else void camera.start()
  }
  $('cameraToggle').addEventListener('click', toggleCamera, { signal })
  $('audioToggle').addEventListener('click', () => {
    if (player.ready()) player.disable()
    else void player.start()
  }, { signal })
  $('sessionToggle').addEventListener('click', () => {
    if (live() && !player.ready()) return void player.start()
    if (cameraOn()) {
      camera.stop()
      player.disable()
    } else {
      void player.start()
      void camera.start()
    }
  }, { signal })
  $('toneSelect').addEventListener('change', event => player.setTone(event.target.value), { signal })
  if (!freePlay) $('patternToggle').addEventListener('click', async () => {
    if (await player.start()) pattern()
  }, { signal })
  function setMode(mode, save) {
    stage.dataset.mode = mode === 'camera' ? 'camera' : 'starfield'
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.mode === stage.dataset.mode))
    if (save) {
      try { localStorage.setItem(displayKey, stage.dataset.mode) } catch {}
    }
  }
  for (const b of buttons) b.addEventListener('click', () => setMode(b.dataset.mode, true), { signal })
  let mode
  try { mode = localStorage.getItem(displayKey) } catch {}
  setMode(theme || mode, false)
  stateChanged({ state: 'idle' })
  label('audioToggle', 'Enable audio', false)

  const rail = $('gsPads')
  const resetSlide = bindFreePads({
    rail, stage, signal, lift: player.liftPointer, canSlide: guide.canSlide,
    async press(index) {
      const step = score().steps[index]
      if (step && await player.tap(step, false, true)) guide.padPlayed(step, index)
    },
  })
  let lastStep, lastPad, lastIndex, lastLevel, labels
  function showPlayer({ pad, step, index, level }) {
    if (lastStep !== step) {
      text($('chordDisplay'), step?.chord || '—')
      text($('pitchDisplay'), step?.notes.map(noteName).join(' · ') || '—')
      text($('chordClasses'),step?.notes.map(n=>noteName(n).replace(/-?\d+$/, '')).join(' · ') || '—')
      if (guide.mode === 'free' && step) text($('gsGoal'), step.chord)
      lastStep = step
    }
    if (lastIndex !== index) {
      for (const item of $('progressionSteps').children) {
        item.toggleAttribute('aria-current', Number(item.dataset.step) === index)
      }
      text($('patternToggle'), index == null ? 'Play' : 'Stop')
      lastIndex = index
    }
    if (lastPad !== pad) {
      for (const item of [lastPad, pad]) {
        const button = item && rail.children[item.index]
        if (!button) continue
        const playing = item === pad
        button.classList.toggle('gs-hearing', playing)
        button.setAttribute('aria-pressed', String(playing))
      }
      lastPad = pad
    }
    const percent = Math.min(100, Math.round(level * 330))
    if (lastLevel !== percent) {
      $('volumeMeter').setAttribute('aria-valuenow', String(percent))
      for (const bar of bars) bar.classList.toggle('lit', percent > Number(bar.dataset.index) * 12.5)
      lastLevel = percent
    }
  }

  // Keep a fixed translation between the audio and animation clocks. The
  // visual engine identifies an onset by its timestamp as well as its ID.
  let audioOrigin
  function frame(timestamp) {
    if (signal.aborted) return
    raf = requestAnimationFrame(frame)
    if (document.hidden || timestamp - lastDraw < (live() || player.ready() ? 15 : reduce.matches ? 120 : 32)) return
    lastDraw = timestamp
    visual.resize(canvas.clientWidth, canvas.clientHeight, Math.min(2, devicePixelRatio || 1))
    const sample = player.sample()
    showPlayer(sample)
    const time = timestamp / 1000
    if (!sample.notes.length) audioOrigin = undefined
    else audioOrigin ??= time - sample.time
    visual.render({ theme: 'Galaxy', time, video: background(), hands, mirror: true,
      reducedMotion: reduce.matches, beat: sample.beat, level: sample.level,
      notes: sample.notes.map(n => ({ ...n, at: audioOrigin + n.at })) })
    // Keep the target hand still between real gestures in Free Play.
    guide.render(time,selection,labels,guide.snapshot(),freePlay || reduce.matches)
    if (guide.mode === 'free' && live()) {
      // Free play keeps a neutral instrument surface, with no target,
      // scoring, upcoming chord or corrective demonstration.
      drawTiles(canvas, labels, { step: { slots: labels.length, slot: -1 }, selection })
    }
  }

  function refresh() {
    resetSlide()
    player.quiet()
    clearHands()
    selection = null
    audioOrigin = undefined
    showPlayer(player.sample())
    labels = []
    for (const step of score().steps) labels[step.slot] = step.chord
  }
  refresh()
  raf = requestAnimationFrame(frame)
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf)
    camera.dispose()
    visual.dispose()
  }, { once: true })
  return {
    tap:player.tap, recordingSource:player.recordingSource, refresh,
    releaseGuide:player.releasePad, setTempo:player.setTempo,
    setExpression(response,depth) {
      controls.setDwell(response)
      filterDepth=depth
    },
    calibrateWrist(reset) {
      const hand=hands.find(hand=>hand.handedness==='Right')
      if(!reset && !hand)return false
      levelOffset=reset ? 0 : .74*(hand.center.y-.5)
      return true
    },
  }
}
