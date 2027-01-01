import { useEffect, useState } from 'react'
import { ROUNDING, LIFTS, PLAN, DAYS } from './data.js'

const KEY = 'sbs21'
const BARBELL = ['Squat', 'Bench Press', 'Block Pulls', 'OHP', 'Incline Press', 'Romanian Deadlift']
const fresh = () => ({
  week: 1, freq: 4, day: 0, logs: {}, notes: {},
  maxes: Object.fromEntries(Object.entries(LIFTS).map(([k, v]) => [k, v.max])),
})
const load = () => {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) } } catch { return fresh() }
}
const round = (x) => Math.round(x / ROUNDING) * ROUNDING

// Same rule as the spreadsheet: a single @8 resets the training max,
// otherwise last week's final-set reps move it up or down.
function trainingMax(s, lift, week) {
  let tm = Number(s.maxes[lift]) || 0
  for (let w = 1; w <= week; w++) {
    const single = Number(s.logs[`${w}|${lift}`]?.single)
    if (single) { tm = single / LIFTS[lift].pct; continue }
    if (w === 1) continue
    const reps = s.logs[`${w - 1}|${lift}`]?.reps
    if (reps === undefined || reps === '') continue
    const prev = PLAN[lift][w - 2]
    const diff = Math.max(-2, Math.min(5, Number(reps) - prev[2]))
    tm *= 1 + prev[6 + diff]
  }
  return tm
}

function plates(total) {
  let side = (total - 45) / 2
  const out = []
  for (const p of [45, 25, 10, 5, 2.5]) while (side >= p) { out.push(p); side -= p }
  return out
}

function RestTimer() {
  const [start, setStart] = useState(null)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!start) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [start])
  const sec = start ? Math.max(0, Math.floor((now - start) / 1000)) : 0
  return (
    <footer className="row">
      <h2>Rest {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</h2>
      <button className="on" onClick={() => { setStart(Date.now()); setNow(Date.now()) }}>Start rest</button>
      <button onClick={() => setStart(null)}>Reset</button>
    </footer>
  )
}

export default function App() {
  const [s, setS] = useState(load)
  const [tab, setTab] = useState('Train')
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* storage unavailable */ }
  }, [s])
  const set = (patch) => setS((old) => ({ ...old, ...patch }))
  const log = (lift, field, value) => setS((old) => {
    const k = `${old.week}|${lift}`
    return { ...old, logs: { ...old.logs, [k]: { ...old.logs[k], [field]: value } } }
  })
  const days = DAYS[s.freq]
  const day = Math.min(s.day, days.length - 1)
  const noteKey = `${s.week}|${s.freq}|${day}`

  const backup = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }))
    a.download = 'sbs21-backup.json'
    a.click()
  }
  const restore = async (e) => {
    try {
      const d = JSON.parse(await e.target.files[0].text())
      if (!d.logs || !d.maxes) throw new Error()
      setS({ ...fresh(), ...d })
    } catch { alert('That file is not a backup from this app.') }
  }

  return (
    <main>
      <div className="row">
        {['Train', 'Setup'].map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}
        <select aria-label="Week" value={s.week} onChange={(e) => set({ week: Number(e.target.value), day: 0 })}>
          {Array.from({ length: 21 }, (_, i) => <option key={i} value={i + 1}>Week {i + 1}</option>)}
        </select>
      </div>

      {tab === 'Setup' ? (
        <>
          <section>
            <label>Days per week
              <select value={s.freq} onChange={(e) => set({ freq: Number(e.target.value), day: 0 })}>
                {Object.keys(DAYS).map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
          </section>
          <section>
            <h2>Starting maxes (lb)</h2>
            {Object.keys(LIFTS).map((l) => (
              <label key={l}>{l}
                <input type="number" inputMode="decimal" value={s.maxes[l]}
                  onChange={(e) => set({ maxes: { ...s.maxes, [l]: e.target.value } })} />
              </label>
            ))}
          </section>
          <section>
            <h2>Backup and restore</h2>
            <button onClick={backup}>Download backup</button>
            <label>Restore from file<input type="file" accept=".json" onChange={restore} /></label>
          </section>
        </>
      ) : (
        <>
          <div className="row" style={{ marginTop: 10 }}>
            {days.map((_, i) => (
              <button key={i} className={i === day ? 'on' : ''} onClick={() => set({ day: i })}>Day {i + 1}</button>
            ))}
          </div>
          {days[day].map((lift) => {
            const [intensity, reps, target, sets] = PLAN[lift][s.week - 1]
            const tm = trainingMax(s, lift, s.week)
            const weight = round(tm * intensity)
            const entry = s.logs[`${s.week}|${lift}`] || {}
            const volume = entry.reps ? weight * (reps * (sets - 1) + Number(entry.reps)) : 0
            return (
              <section key={lift}>
                <h2>{lift}</h2>
                <div className="weight">{weight} lb</div>
                <div>{sets} sets of {reps}, aiming for {target} on the last set</div>
                <small>Training max {round(tm)} lb, {Math.round(intensity * 1000) / 10}%</small>
                {BARBELL.includes(lift) && (
                  <div className="row"><small>Each side</small>
                    {plates(weight).map((p, i) => <span className="plate" key={i}>{p}</span>)}
                  </div>
                )}
                <div className="row">
                  {[['reps', 'Last-set reps'], ['single', 'Single @8 (optional)']].map(([f, text]) => (
                    <label key={f}>{text}
                      <input type="number" inputMode="decimal" value={entry[f] ?? ''}
                        onChange={(e) => log(lift, f, e.target.value)} />
                    </label>
                  ))}
                </div>
                {volume > 0 && <small>Volume {volume.toLocaleString()} lb</small>}
              </section>
            )
          })}
          <section>
            <label>Accessories and notes
              <textarea rows="4" value={s.notes[noteKey] || ''}
                onChange={(e) => set({ notes: { ...s.notes, [noteKey]: e.target.value } })} />
            </label>
          </section>
        </>
      )}
      <RestTimer />
    </main>
  )
}
