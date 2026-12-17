import { InstrumentAudio, DEFAULT_CONTROLS } from '../../src/engine/audio/index.js'
import { PerformanceBus } from '../../src/engine/music/performance.js'
import { Sequencer } from '../../src/engine/sequencer/index.js'
import { presetFor } from './score.js'

// The only live audio graph for this mount. Visual note intervals use its
// clock, including future edges already scheduled by the phrase transport.
export function createPlayer({ signal, tone, bpm, onAudio, onError }) {
  const audio = new InstrumentAudio({ preset: presetFor(tone) })
  const clock = () => audio.currentTime
  const voices = new Map()
  const samples = new Float32Array(512)
  let padRevision=0
  let enabled = false, ticket = 0, padTimer, pad = null, gesture = null, phrase = []

  function send(event) {
    const accepted = audio.dispatch(event)
    if (event.type === 'noteOn') {
      if (!accepted) throw Error('Voice unavailable')
      voices.set(event.id, { ...event, end: Infinity })
    } else if (event.type === 'noteOff' && voices.has(event.id)) {
      voices.get(event.id).end = event.at
    }
    return accepted
  }
  const bus = new PerformanceBus({ send, clock })
  const sequencer = new Sequencer({
    clock, send, bpm: Math.min(400, Math.max(20, bpm)),
    release(source, at) {
      audio.releaseSource(source, at)
      for (const [id, v] of voices) if (v.source === source) voices.delete(id)
    },
  })

  const ready = () => enabled && audio.context?.state === 'running' && !signal.aborted
  function quiet() {
    padRevision++
    ticket++
    clearTimeout(padTimer)
    pad = gesture = null
    sequencer.stop()
    bus.releaseAll()
    voices.clear()
    audio.panic()
  }
  function disable() {
    enabled = false
    quiet()
    onAudio(false)
  }

  async function start() {
    if (signal.aborted || document.hidden) return false
    if (ready()) return true
    const thisStart = ++ticket
    try {
      const first = !audio.context
      const pending = audio.start()
      if (first) audio.context?.addEventListener('statechange', () => {
        if (enabled && !ready()) disable()
      }, { signal })
      await pending
      if (signal.aborted || ticket !== thisStart || document.hidden) return false
      if (audio.context.state !== 'running') throw Error()
      enabled = true
      onAudio(true)
      return true
    } catch {
      if (!signal.aborted && thisStart === ticket) {
        disable()
        onError('Couldn’t start audio. Check this device’s sound settings.')
      }
      return false
    }
  }

  function releasePad() {
    clearTimeout(padTimer)
    if (pad) bus.handle({ type: 'release', source: 'pad', id: 'tap' })
    pad = null
  }
  function release(id) {
    if (bus.handle({ type: 'release', source: 'gesture', id })) gesture = null
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) disable() }, { signal })
  signal.addEventListener('abort', () => {
    quiet()
    sequencer.dispose()
    void audio.dispose().catch(() => {})
  }, { once: true })

  return {
    start, disable, ready, quiet, release,
    setTone(key) { audio.setPreset(presetFor(key)) },
    control: event => bus.handle(event),
    neutral() {
      for (const name of ['volume', 'cutoff']) {
        bus.handle({ type: 'control', name, value: DEFAULT_CONTROLS[name] })
      }
    },
    get gesture() { return ready() ? gesture?.step : null },
    releasePad() { padRevision++; releasePad() },
    async tap(step, sustain=false) {
      const revision=++padRevision
      if (!await start() || !ready() || revision!==padRevision) return false
      releasePad()
      if (gesture) release(gesture.id)
      sequencer.stop()
      if (bus.handle({ type: 'press', id: 'tap', source: 'pad', notes: step.notes })) {
        pad = step
        if (!sustain) padTimer = setTimeout(releasePad, 1050)
        document.dispatchEvent(new CustomEvent("gesturelab:preview",{detail:{chord:step.chord}}))
        return true
      }
    },
    strike(step, { id, velocity }) {
      if (!ready() || !step || gesture) return false
      sequencer.stop()
      releasePad()
      if (!bus.handle({ type: 'press', id, velocity, source: 'gesture', notes: step.notes })) return false
      gesture = { step, id }
      document.dispatchEvent(new CustomEvent("gesturelab:manual-chord",{detail:{chord:step.chord}}))
      return true
    },
    pattern(steps) {
      if (sequencer.playing) return sequencer.stop()
      if (!ready()) return
      releasePad()
      if (gesture) release(gesture.id)
      phrase = steps.slice(0, 4)
      sequencer.play(phrase, { loop: false })
    },
    async recordingSource(abort) {
      abort.throwIfAborted()
      const ok = await start()
      abort.throwIfAborted()
      signal.throwIfAborted()
      if (!ok || !ready()) throw Error('Enable audio and try recording again.')
      return audio.analyser
    },
    sample() {
      const time = clock(), notes = []
      for (const [id, v] of voices) {
        if (time >= v.end) voices.delete(id)
        else if (time >= v.at) notes.push(v)
      }
      let energy = 0
      if (ready()) {
        audio.analyser.getFloatTimeDomainData(samples)
        for (const n of samples) energy += n * n
      }
      const index = sequencer.position?.index
      return { notes, time, level: Math.sqrt(energy / samples.length),
        step: gesture?.step ?? pad ?? phrase[index], pad, index }
    },
  }
}
