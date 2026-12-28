// Persistent, warm Windows SAPI synthesizer.
// Keeps one PowerShell + System.Speech process alive between phrases so each
// reply synthesizes in tens of milliseconds instead of paying the ~1.2s cold
// process startup every turn. Falls back to one-shot synthesize on any failure
// and cancels in-flight speech immediately on AbortSignal (barge-in).
import { spawn as nodeSpawn } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { synthesize } from './streams/synthetic.mjs'

const WARM_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$defaultVoice = $s.Voice
$zhVoice = $null
foreach ($v in $s.GetInstalledVoices()) {
  if ($v.Enabled -and $v.VoiceInfo.Culture.Name -like 'zh-*') { $zhVoice = $v.VoiceInfo.Name; break }
}
$s.SetOutputToNull()
$s.Rate = 1
$s.Volume = 100
$s.Speak('')
[Console]::Out.WriteLine('SIDIVER_TTS_READY')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq 'QUIT') { break }
  $idx = $line.IndexOf(':')
  if ($idx -lt 1) { continue }
  $id = $line.Substring(0, $idx)
  $payload = $line.Substring($idx + 1)
  try {
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload))
    $req = $json | ConvertFrom-Json
    $text = [string]$req.text
    $voiceName = ''
    if ($req.voice) { $voiceName = [string]$req.voice }
    elseif ($text -match '[㐀-鿿]' -and $zhVoice) { $voiceName = $zhVoice }
    elseif ($defaultVoice) { $voiceName = $defaultVoice.Name }
    if ($voiceName) { try { $s.SelectVoice($voiceName) } catch {} }
    if ($null -ne $req.rate) { $s.Rate = [int]$req.rate } else { $s.Rate = 1 }
    $s.Volume = 100
    $out = New-Object System.IO.MemoryStream
    $s.SetOutputToAudioStream($out, $format)
    $s.Speak($text)
    $s.SetOutputToNull()
    $bytes = $out.ToArray()
    [Console]::Out.WriteLine($id + ':' + 'OK' + ':' + [Convert]::ToBase64String($bytes))
  } catch {
    try { $s.SetOutputToNull() } catch {}
    [Console]::Out.WriteLine($id + ':' + 'ERR')
  }
  [Console]::Out.Flush()
}
$s.Dispose()
`

const encodedScript = Buffer.from(WARM_SCRIPT, 'utf16le').toString('base64')

function abortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' })
}

export function createSapiSynthesizer({
  platform = process.platform,
  spawnImpl = nodeSpawn,
  fallback = synthesize,
  systemRoot = process.env.SystemRoot,
  readyTimeoutMs = 8000,
} = {}) {
  let proc = null
  let readyPromise = null
  let rl = null
  let seq = 0
  let closed = false
  let tail = Promise.resolve()
  const jobs = new Map()

  const rejectAllJobs = (error) => {
    for (const [, job] of [...jobs.entries()]) {
      clearTimeout(job.timer)
      job.signal?.removeEventListener('abort', job.onAbort)
      jobs.delete(job.id)
      job.reject(error)
    }
  }

  const killProc = () => {
    const p = proc
    proc = null
    readyPromise = null
    if (rl) {
      try { rl.close() } catch {}
      rl = null
    }
    if (p) {
      try { p.stdin?.end() } catch {}
      try { p.kill() } catch {}
    }
  }

  const handleLine = (line) => {
    if (line === 'SIDIVER_TTS_READY') return // readiness is observed via flag/event below
    const parts = line.split(':')
    if (parts.length < 3 || parts[1] === 'SIDIVER_TTS_READY') return
    const [id, status, b64] = parts
    const job = jobs.get(id)
    if (!job) return
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort', job.onAbort)
    jobs.delete(id)
    if (status === 'OK' && b64) {
      job.resolve(Buffer.from(b64, 'base64'))
    } else {
      job.reject(Error('warm synth failed'))
    }
  }

  const readyWatchers = new Set()
  const notifyReady = () => {
    for (const fn of [...readyWatchers]) fn(true)
    readyWatchers.clear()
  }

  const ensureProc = () => {
    if (closed || platform !== 'win32') return null
    if (proc && proc.exitCode === null && !proc.killed) return proc
    const exe = join(systemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const child = spawnImpl(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodedScript], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    proc = child
    let sawReady = false
    readyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('TTS warm start timed out')), readyTimeoutMs)
      timer.unref?.()
      readyWatchers.add((ok) => {
        clearTimeout(timer)
        if (ok) resolve(true)
        else reject(Error('TTS warm process exited'))
      })
      child.once('exit', () => {
        clearTimeout(timer)
        reject(Error('TTS warm process exited early'))
      })
    })
    readyPromise.catch(() => {})
    child.stdin?.on('error', () => {})
    child.on('error', () => {
      if (proc === child) killProc()
      for (const fn of [...readyWatchers]) fn(false)
      readyWatchers.clear()
      rejectAllJobs(Error('TTS warm process error'))
    })
    child.on('close', () => {
      if (proc !== child) return
      killProc()
      for (const fn of [...readyWatchers]) fn(false)
      readyWatchers.clear()
      rejectAllJobs(Error('TTS warm process closed'))
    })
    rl = createInterface({ input: child.stdout, crlfDelay: Infinity })
    rl.on('line', (line) => {
      const trimmed = line.trim()
      if (trimmed === 'SIDIVER_TTS_READY') {
        sawReady = true
        notifyReady()
        return
      }
      handleLine(trimmed)
    })
    void sawReady
    return child
  }

  const warmSpeak = async (text, signal, opts = {}) => {
    const child = ensureProc()
    if (!child || !readyPromise) throw Error('warm unavailable')
    if (signal?.aborted) throw abortError()
    await readyPromise
    if (signal?.aborted) throw abortError()
    if (proc !== child || child.exitCode !== null) throw Error('warm exited')
    const id = 't' + (++seq).toString(36)
    const payload = Buffer.from(JSON.stringify({ text, voice: opts.voice || '', rate: opts.rate }), 'utf8').toString('base64')
    return await new Promise((resolve, reject) => {
      const job = { id, resolve, reject, signal, timer: null, onAbort: null }
      job.timer = setTimeout(() => {
        if (!jobs.has(id)) return
        jobs.delete(id)
        reject(Error('TTS job timeout'))
      }, 15000)
      job.timer.unref?.()
      job.onAbort = () => {
        if (!jobs.delete(id)) return
        clearTimeout(job.timer)
        // Kill immediately so SAPI stops synthesizing the interrupted sentence now.
        killProc()
        reject(abortError())
      }
      jobs.set(id, job)
      if (signal) signal.addEventListener('abort', job.onAbort, { once: true })
      try {
        child.stdin.write(id + ':' + payload + '\n')
      } catch (err) {
        clearTimeout(job.timer)
        signal?.removeEventListener('abort', job.onAbort)
        jobs.delete(id)
        reject(err)
      }
    })
  }

  const speak = (text, signal, opts = {}) => {
    const clean = String(text || '').trim().slice(0, 300)
    if (!clean) return Promise.resolve(Buffer.alloc(0))
    if (signal?.aborted) return Promise.reject(abortError())
    if (platform !== 'win32') return fallback(clean, signal, { language: opts.language || 'zh', ...opts })
    const run = async () => {
      if (signal?.aborted) throw abortError()
      try {
        const pcm = await warmSpeak(clean, signal, opts)
        if (pcm?.length) return pcm
        throw Error('empty warm pcm')
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err
        // One-shot fallback keeps TTS reliable even if PowerShell/SAPI failed once.
        return await fallback(clean, signal, { language: opts.language || 'zh', ...opts })
      }
    }
    const result = tail.then(run, run)
    tail = result.catch(() => {})
    return result
  }

  speak.close = () => {
    closed = true
    rejectAllJobs(Error('TTS closed'))
    killProc()
  }
  speak.warm = () => {
    if (closed || platform !== 'win32') return
    try {
      ensureProc()
    } catch {}
  }
  return speak
}
