import { motion } from 'motion/react'
import { Calendar, Pause, Play } from 'lucide-react'
import { usePrefs } from '../lib/prefs'
import { useApp } from '../lib/store'

export function SeasonDock() {
  const { monthIndex, setMonthIndex, playingSeason, setPlayingSeason } = useApp()
  const { t, monthName } = usePrefs()

  return (
    <div className="season-dock-wrap">
      <motion.div
        className="season-dock"
        data-testid="season-dock"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.18 }}
      >
        <button
          type="button"
          onClick={() => setPlayingSeason(!playingSeason)}
          title={playingSeason ? t('map.pauseSeason') : t('map.playSeason')}
          style={{
            border: 'none',
            background: playingSeason ? 'rgba(251, 191, 36, 0.22)' : 'rgba(52, 211, 153, 0.18)',
            color: playingSeason ? '#fbbf24' : '#6ee7b7',
            borderRadius: '999px',
            width: 28,
            height: 28,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {playingSeason ? <Pause size={13} /> : <Play size={13} />}
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, paddingLeft: 3, color: 'var(--text-muted)', fontSize: '0.72rem' }}>
          <Calendar size={12} />
        </div>

        {Array.from({ length: 12 }, (_, idx) => (
          <button
            key={idx}
            type="button"
            className={`season-month-btn ${monthIndex === idx ? 'active' : ''}`}
            onClick={() => {
              setPlayingSeason(false)
              setMonthIndex(idx)
            }}
          >
            {monthName(idx)}
          </button>
        ))}
      </motion.div>
    </div>
  )
}
