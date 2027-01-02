import { useEffect, useState } from 'preact/hooks'

export interface Timer { label: string; total: number; endsAt: number }

let timer: Timer | null = null
let done: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

let audio: AudioContext | undefined
function beep() {
  navigator.vibrate?.([200, 100, 200])
  if (!audio) return
  for (const at of [0, 0.25]) {
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = 880
    g.gain.value = 0.2
    o.connect(g).connect(audio.destination)
    o.start(audio.currentTime + at)
    o.stop(audio.currentTime + at + 0.15)
  }
}

/** Call from a tap, which is when phones allow sound to be switched on. */
export function allowSound() {
  audio ??= new AudioContext()
  void audio.resume()
}

export function startTimer(label: string, seconds: number) {
  stopTimer()
  if (seconds <= 0) return
  allowSound()
  timer = { label, total: seconds, endsAt: Date.now() + seconds * 1000 }
  done = setTimeout(() => { beep(); timer = null; notify() }, seconds * 1000)
  notify()
}
export function stopTimer() {
  clearTimeout(done)
  timer = null
  notify()
}

export function useTimer(): (Timer & { left: number }) | null {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    const every = setInterval(() => timer && l(), 250)
    return () => { listeners.delete(l); clearInterval(every) }
  }, [])
  return timer && { ...timer, left: Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000)) }
}

/** The time now, once a second while `on`. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!on) return
    const every = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(every)
  }, [on])
  return now
}

/** Keep the screen on during a session, where the phone allows it. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let ended = false
    const request = async () => {
      if (document.hidden) return
      const l = await navigator.wakeLock?.request('screen').catch(() => undefined)
      if (ended) void l?.release()
      else lock = l
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => { ended = true; document.removeEventListener('visibilitychange', request); void lock?.release() }
  }, [])
}
