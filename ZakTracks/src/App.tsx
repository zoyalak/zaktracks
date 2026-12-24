import { Fragment, useCallback, useRef, useState } from 'react'
import { useApp } from './state/AppContext'
import { todayKey } from './lib/date'
import { eatenKcalOn, targetsFor } from './lib/selectors'
import { fuelGoalFor } from './lib/fuel'
import AddMealSheet from './components/AddMealSheet'
import Auth from './components/Auth'
import Onboarding from './components/Onboarding'
import Activity from './screens/Activity'
import Today from './screens/Today'
import Week from './screens/Week'
import Foods from './screens/Foods'
import Profile, { type ProfileGuard } from './screens/Profile'
import ProfileClassic from './screens/ProfileClassic'
import { CloverLogo, Sheet } from './components/ui'
import { Icon, type IconName } from './components/icons'

type Tab = 'activity' | 'today' | 'week' | 'foods' | 'profile'

interface TabDef {
  id: Tab
  label: string
  icon: IconName
}

/** Mode 2 — the Fuel engine. Tabs before Foods sit left of the +, the rest right. */
const FUEL_TABS: TabDef[] = [
  { id: 'today', label: 'Track', icon: 'track' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'week', label: 'Logs', icon: 'logs' },
  { id: 'foods', label: 'Foods', icon: 'foods' },
  { id: 'profile', label: 'Profile', icon: 'profile' },
]

/** Mode 1 — the app before Fuel (no chat tab). */
const COACH_TABS: TabDef[] = [
  { id: 'today', label: 'Track', icon: 'track' },
  { id: 'week', label: 'Logs', icon: 'logs' },
  { id: 'foods', label: 'Foods', icon: 'foods' },
  { id: 'profile', label: 'Profile', icon: 'profile' },
]

export default function App() {
  const { ready, profile, user, meals, settings, appMode } = useApp()
  const [tab, setTab] = useState<Tab>('today')
  const [pendingTab, setPendingTab] = useState<Tab | null>(null)
  const [adding, setAdding] = useState(false)
  /** The day the Track screen is showing — also where a new meal lands. */
  const [day, setDay] = useState(todayKey())

  // The You tab registers a guard here so switching tabs mid-edit can ask
  // "save changes?" instead of silently dropping the draft.
  const guardRef = useRef<ProfileGuard | null>(null)
  const onGuard = useCallback((g: ProfileGuard | null) => {
    guardRef.current = g
  }, [])

  if (!ready) {
    return (
      <div className="app" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div className="center">
          <CloverLogo size={52} className="splash-logo" />
          <div className="splash-word">ZakTracks</div>
        </div>
      </div>
    )
  }

  // Accounts keep each person's logs separate on a shared device.
  if (!user) return <Auth />

  if (!profile) return <Onboarding />

  const tabs = appMode === 'coach' ? COACH_TABS : FUEL_TABS
  // The two modes share a tab bar shape, but not its labels: after a switch,
  // a tab the new mode doesn't have (Activity) falls back to Track.
  const active: Tab = tabs.some((t) => t.id === tab) ? tab : 'today'

  // The + sits in an empty slot before Foods; its offset keeps it over that
  // slot when the two sides hold a different number of tabs.
  const slotIndex = tabs.findIndex((t) => t.id === 'foods')
  const cols = tabs.length + 1
  const slotShift = (slotIndex + 0.5) / cols - 0.5

  const goTab = (t: Tab) => {
    if (t === active) return
    if (active === 'profile' && guardRef.current?.isDirty()) {
      setPendingTab(t)
      return
    }
    setTab(t)
  }

  const discardAndLeave = () => {
    const target = pendingTab
    guardRef.current?.discard()
    setPendingTab(null)
    if (target) setTab(target)
  }

  const saveAndLeave = () => {
    const target = pendingTab
    if (!target) return
    void Promise.resolve(guardRef.current?.save()).then((ok) => {
      setPendingTab(null)
      // Only leave when the save passed (it can be blocked by validation).
      if (ok) setTab(target)
    })
  }

  // The Fuel engine's goal (base + movement − deficit) is the target everywhere
  // food is measured against it, in Fuel mode only; Coach mode measures against
  // the profile plan, as it did before Fuel existed.
  const targets = targetsFor(
    profile,
    appMode === 'coach'
      ? null
      : fuelGoalFor(
          settings.fuel ?? null,
          settings.fuelDays,
          todayKey(),
          (d) => eatenKcalOn(meals, d),
          profile,
        ),
  )

  return (
    <>
      <div key={appMode} className="app">

        <div className="brandbar">
          <CloverLogo
            size={30}
            className="brand-dot"
            style={{ width: 30, height: 30, display: 'block' }}
          />
        </div>
        {active === 'activity' && <Activity />}
        {active === 'today' && <Today date={day} onDate={setDay} />}
        {active === 'week' && <Week />}
        {active === 'foods' && <Foods />}
        {active === 'profile' &&
          (appMode === 'coach' ? <ProfileClassic onGuard={onGuard} /> : <Profile onGuard={onGuard} />)}
      </div>
      <nav className="bottomnav">
        <div
          className="bottomnav-inner"
          key={appMode}
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
        >
          {tabs.map((t, i) => (
            <Fragment key={t.id}>
              {/* Empty column before Foods that leaves room for the + button. */}
              {i === slotIndex && <span className="navslot" aria-hidden />}
              <button
                className={`navitem${active === t.id ? ' active' : ''}`}
                onClick={() => goTab(t.id)}
                aria-current={active === t.id}
              >
                <span className="ico" aria-hidden>
                  <Icon name={t.icon} size={20} />
                </span>
                {t.label}
              </button>
            </Fragment>
          ))}
        </div>
        <button
          className="fab"
          aria-label="Add meal"
          style={{ left: `calc(50% + min(100vw, 480px) * ${slotShift})` }}
          onClick={() => setAdding(true)}
        >
          +
        </button>
      </nav>

      <AddMealSheet
        open={adding}
        onClose={() => setAdding(false)}
        // From the Track screen the sheet opens on the day you're viewing;
        // elsewhere it starts on today. Saving jumps Track to the day that
        // was logged, so the meal you just added is what you see.
        date={active === 'today' ? day : todayKey()}
        goalKcal={targets.goalKcal}
        onSaved={(meal) => setDay(meal.date)}
      />
      {pendingTab !== null && (
        <Sheet
          open
          onClose={() => setPendingTab(null)}
          title="Unsaved changes"
          sub="You changed your plan but haven't saved it yet. Save your changes before leaving?"
        >
          <div className="btn-row">
            <button className="btn ghost" onClick={discardAndLeave}>
              Discard changes
            </button>
            <button className="btn primary" onClick={saveAndLeave}>
              Save changes
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
