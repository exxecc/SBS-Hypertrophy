import { useEffect, useState } from 'react'
import { LIFTS, PLAN, DAYS } from './data.js'

const KEY = 'sbs21'
const DELOAD = [7, 14, 21]
const SQUAT = 'Front Squat,Paused Squat,High Bar Squat,Beltless Squat,Wider Stance Squat,Narrower Stance Squat,Box Squat,Pin Squat,Half Squat,Good Morning,Squat With Slow Eccentric,Leg Press,Hack Squat,Bulgarian Split Squat,Lunges'
const BENCH = 'Close Grip Bench,Long Pause Bench,Spoto Press,Incline Press,Wider Grip Bench,Board Press,Pin Press,Slingshot Bench,Bench With Feet Up,Bench With Slow Eccentric,DB Bench'
// Auxiliary slots and their choices, copied from the spreadsheet's dropdowns.
// Keys are the slot's original lift, so saved history stays attached.
const AUX = {
  'Leg Press': ['Squat auxiliary 1', SQUAT],
  'Hack Squat': ['Squat auxiliary 2', SQUAT],
  'Incline Press': ['Bench auxiliary 1', BENCH],
  'DB Bench': ['Bench auxiliary 2', BENCH],
  'Romanian Deadlift': ['Deadlift auxiliary', 'Sumo Deadlift,Conventional Deadlift,Block Pull,Rack Pull,Deficit Deadlift,Romanian Deadlift,Stiff Leg Deadlift,Snatch Grip Deadlift,Trap Bar Deadlift'],
  'DB OHP': ['OHP auxiliary', 'Push Press,Behind The Neck OHP,Seated OHP,Incline Press,DB OHP'],
}
const NO_PLATES = ['Leg Press', 'Hack Squat', 'Bulgarian Split Squat', 'Lunges', 'DB Bench', 'DB OHP', 'Trap Bar Deadlift']
const UNITS = {
  lb: { bar: 45, rounding: 5, plates: [45, 25, 10, 5, 2.5] },
  kg: { bar: 20, rounding: 2.5, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
}

// Added exercises use the auxiliary progression (all auxiliary slots share it).
const AUX_PLAN = 'Leg Press'
const planOf = (lift) => PLAN[lift] || PLAN[AUX_PLAN]
const customOf = (s, id) => s.custom.find((c) => c.id === id)
const nameOf = (s, lift) => customOf(s, lift)?.name || s.names[lift] || lift
const dayList = (s, week, day) => [
  ...DAYS[s.freq][day],
  ...s.custom.filter((c) => week >= c.start && (c.end === null || week <= c.end)
    && Math.min(c.day, DAYS[s.freq].length - 1) === day).map((c) => c.id),
]
const liftDone = (s, week, lift) => {
  const e = s.logs[`${week}|${lift}`]
  if (!e) return false
  if (!e.done) return Boolean(e.reps) // logged before set boxes existed
  return e.done.slice(0, planOf(lift)[week - 1][3]).filter(Boolean).length === planOf(lift)[week - 1][3]
}
const dayDone = (s, week, day) => dayList(s, week, day).every((l) => liftDone(s, week, l))
const weekDone = (s, week) => DAYS[s.freq].every((_, i) => dayDone(s, week, i))

// Open on the latest week you've trained, or the next one if it is finished.
function resume(s) {
  const trained = Object.entries(s.logs)
    .filter(([, e]) => e.done ? e.done.some(Boolean) : e.reps)
    .map(([k]) => parseInt(k, 10))
  let week = Math.max(1, ...trained)
  if (weekDone(s, week)) week = Math.min(21, week + 1)
  const day = DAYS[s.freq].findIndex((_, i) => !dayDone(s, week, i))
  return { ...s, week, day: Math.max(0, day) }
}
const fresh = () => ({
  week: 1, freq: 4, day: 0, logs: {}, notes: {}, names: {}, custom: [], unit: 'lb', rounding: 5,
  maxes: Object.fromEntries(Object.entries(LIFTS).map(([k, v]) => [k, v.max])),
})
const load = () => {
  try { return resume({ ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }) } catch { return fresh() }
}

// Same rule as the spreadsheet: a single @8 resets the training max,
// otherwise last week's final-set reps move it up or down.
function trainingMax(s, lift, week) {
  const custom = customOf(s, lift)
  const start = custom ? custom.start : 1
  let tm = custom ? custom.weight / planOf(lift)[start - 1][0] : Number(s.maxes[lift]) || 0
  for (let w = start; w <= week; w++) {
    const single = DELOAD.includes(w) ? 0 : Number(s.logs[`${w}|${lift}`]?.single)
    if (single) { tm = single / (LIFTS[lift] || LIFTS[AUX_PLAN]).pct; continue }
    if (w === start || DELOAD.includes(w - 1)) continue
    const reps = s.logs[`${w - 1}|${lift}`]?.reps
    if (reps === undefined || reps === '') continue
    const prev = planOf(lift)[w - 2]
    const diff = Math.max(-2, Math.min(5, Number(reps) - prev[2]))
    tm *= 1 + prev[6 + diff]
  }
  return tm
}

function plates(total, { bar, plates: sizes }) {
  let side = (total - bar) / 2
  const out = []
  for (const p of sizes) while (side >= p) { out.push(p); side -= p }
  return out
}

export default function App() {
  const [s, setS] = useState(load)
  const [tab, setTab] = useState('Train')
  const [open, setOpen] = useState({})
  const [editing, setEditing] = useState(null)
  const [armed, setArmed] = useState(false)
  const [draft, setDraft] = useState(null)
  useEffect(() => {
    if (!armed) return
    const id = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(id)
  }, [armed])
  const resetProgress = () => {
    if (armed !== 'reset') return setArmed('reset')
    const custom = s.custom.filter((c) => c.end === null).map((c) => ({ ...c, start: 1 }))
    set({ logs: {}, notes: {}, custom, week: 1, day: 0 })
    setOpen({})
    setEditing(null)
    setArmed(false)
  }
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* storage unavailable */ }
  }, [s])
  const set = (patch) => setS((old) => ({ ...old, ...patch }))
  const log = (lift, field, value) => setS((old) => {
    const k = `${old.week}|${lift}`
    return { ...old, logs: { ...old.logs, [k]: { done: old.logs[k] ? old.logs[k].done : [], ...old.logs[k], [field]: value } } }
  })
  const days = DAYS[s.freq]
  const day = Math.min(s.day, days.length - 1)
  const noteKey = `${s.week}|${s.freq}|${day}`

  const addExercise = () => {
    const custom = { id: `x${Date.now()}`, name: draft.name.trim(), weight: Number(draft.weight), day, start: s.week, end: null }
    set({ custom: [...s.custom, custom] })
    setDraft(null)
  }
  // Removes it from this week onward; earlier weeks keep it and their history.
  const removeExercise = (id) => {
    if (armed !== id) return setArmed(id)
    setS((old) => ({
      ...old,
      custom: old.custom.map((c) => (c.id === id ? { ...c, end: old.week - 1 } : c)).filter((c) => c.end === null || c.end >= c.start),
      logs: Object.fromEntries(Object.entries(old.logs).filter(([k]) => {
        const [w, lift] = k.split('|')
        return lift !== id || Number(w) < old.week
      })),
    }))
    setArmed(false)
  }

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
      setS(resume({ ...fresh(), ...d }))
    } catch { alert('That file is not a backup from this app.') }
  }

  return (
    <main>
      <div className="row">
        {['Train', 'Setup'].map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}
        <select aria-label="Week" value={s.week} onChange={(e) => set({ week: Number(e.target.value), day: 0 })}>
          {Array.from({ length: 21 }, (_, i) => <option key={i} value={i + 1}>Week {i + 1}{weekDone(s, i + 1) ? ' ✓' : ''}</option>)}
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
            <h2>Units and rounding</h2>
            <div className="row">
              <label>Units
                <select value={s.unit} onChange={(e) => set({ unit: e.target.value, rounding: UNITS[e.target.value].rounding })}>
                  <option>lb</option><option>kg</option>
                </select>
              </label>
              <label>Round weights to
                <select value={s.rounding} onChange={(e) => set({ rounding: Number(e.target.value) })}>
                  {[1, 2, 2.5, 5].map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
            </div>
            <small>Changing units doesn&apos;t convert your maxes, so re-enter them.</small>
          </section>
          <section>
            <h2>Starting maxes ({s.unit})</h2>
            {Object.keys(LIFTS).map((l) => (
              <div key={l} style={{ marginTop: 10 }}>
                <small>{AUX[l] ? AUX[l][0] : l}</small>
                <div className="row">
                  {AUX[l] && (
                    <label>
                      <select aria-label={AUX[l][0]} style={{ width: '100%' }} value={nameOf(s, l)}
                        onChange={(e) => set({ names: { ...s.names, [l]: e.target.value } })}>
                        {AUX[l][1].split(',').map((n) => <option key={n}>{n}</option>)}
                      </select>
                    </label>
                  )}
                  <label>
                    <input aria-label={`${nameOf(s, l)} max`} type="number" inputMode="decimal" value={s.maxes[l]}
                      onChange={(e) => set({ maxes: { ...s.maxes, [l]: e.target.value } })} />
                  </label>
                </div>
              </div>
            ))}
          </section>
          <section>
            <h2>Reset progress</h2>
            <p><small>Clears completed sets, reps, singles and notes. Your setup stays.</small></p>
            <button className={armed === 'reset' ? 'on' : ''} onClick={resetProgress}>
              {armed === 'reset' ? 'Press again to reset' : 'Reset progress'}
            </button>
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
              <button key={i} className={i === day ? 'on' : ''} onClick={() => set({ day: i })}>Day {i + 1}{dayDone(s, s.week, i) ? ' ✓' : ''}</button>
            ))}
          </div>
          {dayList(s, s.week, day).map((lift) => {
            const [intensity, reps, target, sets] = planOf(lift)[s.week - 1]
            const tm = trainingMax(s, lift, s.week)
            const weight = Math.round((tm * intensity) / s.rounding) * s.rounding
            const key = `${s.week}|${lift}`
            const entry = s.logs[key] || {}
            const done = entry.done || Array(sets).fill(liftDone(s, s.week, lift))
            const complete = liftDone(s, s.week, lift)
            const deload = DELOAD.includes(s.week)
            const finished = complete && (deload || Boolean(entry.reps))
            const collapsed = finished && editing !== key && !open[key]
            const volume = deload
              ? (complete ? weight * reps * sets : 0)
              : entry.reps ? weight * (reps * (sets - 1) + Number(entry.reps)) : 0
            const name = nameOf(s, lift)
            const toggle = (i) => {
              log(lift, 'done', Array.from({ length: sets }, (_, j) => (j === i ? !done[j] : Boolean(done[j]))))
              setOpen({ ...open, [key]: false })
            }
            return (
              <section key={key}
                onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditing(null) }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h2>{complete ? '✓ ' : ''}{name}</h2>
                  {customOf(s, lift) && (
                    <button aria-label={`Delete ${name}`} className={armed === lift ? 'on' : ''}
                      style={{ marginLeft: 'auto' }} onClick={() => removeExercise(lift)}>
                      {armed === lift ? 'Delete?' : '🗑'}
                    </button>
                  )}
                  {finished && (
                    <button onClick={() => setOpen({ ...open, [key]: collapsed })}>{collapsed ? 'Show' : 'Hide'}</button>
                  )}
                </div>
                {collapsed ? (
                  <small>{weight} {s.unit}, {sets} sets done{deload ? ' (deload)' : `, ${entry.reps} reps on the last`}</small>
                ) : (
                  <>
                    <div className="weight">{weight} {s.unit}</div>
                    <div>{deload ? `Deload: ${sets} sets of ${reps}` : `${sets} sets of ${reps}, aiming for ${target} on the last set`}</div>
                    <small>Training max {Math.round(tm * 10) / 10} {s.unit}, {Math.round(intensity * 1000) / 10}%</small>
                    {!customOf(s, lift) && !NO_PLATES.includes(name) && (
                      <div className="row"><small>Each side</small>
                        {plates(weight, UNITS[s.unit]).map((p, i) => <span className="plate" key={i}>{p}</span>)}
                      </div>
                    )}
                    <div className="row" style={{ margin: '10px 0' }}>
                      {Array.from({ length: sets }, (_, i) => (
                        <button key={i} className={done[i] ? 'on' : ''} aria-pressed={Boolean(done[i])}
                          style={{ flex: 1 }} onClick={() => toggle(i)}>
                          {done[i] ? '✓' : `Set ${i + 1}`}
                        </button>
                      ))}
                    </div>
                    {!deload && (
                      <div className="row">
                        {[['reps', 'Last-set reps'], ['single', 'Single @8 (optional)']].map(([f, text]) => (
                          <label key={f}>{text}
                            <input type="number" inputMode="decimal" value={entry[f] ?? ''}
                              onFocus={() => setEditing(key)}
                              onChange={(e) => log(lift, f, e.target.value)} />
                          </label>
                        ))}
                      </div>
                    )}
                    {complete && !finished && <small>Enter your last-set reps to finish this lift.</small>}
                    {volume > 0 && <small>Volume {volume.toLocaleString()} {s.unit}</small>}
                  </>
                )}
              </section>
            )
          })}
          {draft ? (
            <section>
              <h2>New exercise</h2>
              <label>Name
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label>Weight for week {s.week} ({s.unit})
                <input type="number" inputMode="decimal" value={draft.weight}
                  onChange={(e) => setDraft({ ...draft, weight: e.target.value })} />
              </label>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="on" disabled={!draft.name.trim() || !(Number(draft.weight) > 0)} onClick={addExercise}>Save exercise</button>
                <button onClick={() => setDraft(null)}>Cancel</button>
              </div>
            </section>
          ) : (
            <button style={{ width: '100%', marginTop: 10 }} onClick={() => setDraft({ name: '', weight: '' })}>Add Exercise</button>
          )}
          <section>
            <label>Accessories and notes
              <textarea rows="4" value={s.notes[noteKey] || ''}
                onChange={(e) => set({ notes: { ...s.notes, [noteKey]: e.target.value } })} />
            </label>
          </section>
        </>
      )}
    </main>
  )
}
