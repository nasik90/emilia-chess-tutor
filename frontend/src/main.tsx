import { Activity, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  ChartNoAxesColumn,
  Settings2,
  GraduationCap,
  CircleHelp,
  RotateCcw,
} from 'lucide-react'
import { Training } from './Training'
import { Progress } from './Progress'
import { Games, PlayGame } from './Games'
import { Modal } from './Board'
import { api, describe } from './core'
import type { Attempt, Course, Duel } from './core'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/manrope'
import './style.css'

const tabs = [
  ['Тренировка', GraduationCap],
  ['Мои партии', BookOpen],
  ['Прогресс', ChartNoAxesColumn],
] as const

function App() {
  const [tab, go] = useState(0),
    [panel, setPanel] = useState(''),
    [duel, setDuel] = useState<Duel>()
  const [theme, setTheme] = useState(() => localStorage.getItem('board') || 'forest')
  const [course, setCourse] = useState<Course>(),
    [history, update] = useState<Attempt[]>([]),
    [error, setError] = useState('')
  const load = () => {
    setError('')
    Promise.all([api<Course>('course'), api<Attempt[]>('attempts')])
      .then(([course, log]) => {
        setCourse(course)
        update(log)
      })
      .catch((e) => setError(describe(e)))
  }
  useEffect(() => {
    load()
    window.speechSynthesis?.getVoices()
  }, [])
  const navigate = (n: number) => {
    setDuel(undefined)
    go(n)
    window.scrollTo(0, 0)
  }
  const play = (d: Duel) => {
    setDuel(d)
    window.scrollTo(0, 0)
  }
  return (
    <div data-theme={theme}>
      <header>
        <div className="shell">
          <button className="logo" onClick={() => navigate(0)}>
            <img src="/knight.svg" alt="" />
            Ход конём
          </button>
          <nav>
            {tabs.map(([title, Icon], i) => (
              <button
                key={title}
                aria-current={tab === i ? 'page' : undefined}
                onClick={() => navigate(i)}
              >
                <Icon />
                {title}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              className="icon"
              title="Как заниматься"
              aria-label="Как заниматься"
              onClick={() => setPanel('help')}
            >
              <CircleHelp />
            </button>
            <button
              className="icon"
              title="Настройки"
              aria-label="Настройки"
              onClick={() => setPanel('settings')}
            >
              <Settings2 />
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {!course ? (
          error ? (
            <div className="card empty pad">
              <h2>Не удалось загрузить занятие</h2>
              <p>{error}</p>
              <button className="primary" onClick={load}>
                <RotateCcw />
                Ещё раз
              </button>
            </div>
          ) : (
            <p>Готовлю позиции…</p>
          )
        ) : (
          <>
            <Activity mode={!duel && tab === 0 ? 'visible' : 'hidden'}>
              <Training
                course={course}
                history={history}
                save={(a) => update((h) => (h.some((old) => old.id === a.id) ? h : [...h, a]))}
                play={play}
              />
            </Activity>
            {tab === 1 && (
              <Activity mode={!duel ? 'visible' : 'hidden'}>
                <Games play={play} />
              </Activity>
            )}
            {tab === 2 && (
              <Progress lessons={course.lessons} history={history} train={() => navigate(0)} />
            )}
            {duel && <PlayGame duel={duel} close={() => setDuel(undefined)} />}
          </>
        )}
      </main>
      {panel === 'help' && (
        <Modal title="Как заниматься" close={() => setPanel('')}>
          <p>
            За занятие разберём пять позиций. Сначала ответь на вопрос Лиса. Затем сделай ход и попробуй
            угадать ответ соперника. Можно нажать по двум полям или перетащить фигуру.
          </p>
          <p>
            После своего хода можно показать на доске и ответ соперника. После проверки нажимай на ходы
            разбора, чтобы увидеть продолжение. «Мой ход» вернёт тебя к своему варианту. «Доиграть»
            запустит партию с компьютером из исходной позиции.
          </p>
          <p>
            Подсказки разрешены. В прогрессе их видно отдельно. Пауза останавливает таймер, а при
            переходе в другую вкладку он останавливается сам.
          </p>
          <p className="muted">
            Позиции для самостоятельных занятий. Разбирай турнирную партию только после её окончания.
          </p>
        </Modal>
      )}
      {panel === 'settings' && (
        <Modal title="Настройки" close={() => setPanel('')}>
          <h3>Цвет доски</h3>
          <div className="segment">
            {['forest', 'blue', 'sand'].map((v, i) => (
              <button
                key={v}
                aria-pressed={theme === v}
                onClick={() => {
                  setTheme(v)
                  localStorage.setItem('board', v)
                }}
              >
                {['Лес', 'Море', 'Песок'][i]}
              </button>
            ))}
          </div>
          <h3>Тренер Лис</h3>
          <p>
            {course?.ai
              ? 'После решения можно задать вопрос подключённой модели.'
              : 'Занятия с готовыми объяснениями. Свободный диалог с моделью отключён.'}
          </p>
          <p>
            Озвучка использует русский голос на устройстве. Игра и анализ работают через Stockfish 19
            Lite.
          </p>
          <a className="link" href="/engine/NOTICES.txt" target="_blank" rel="noreferrer">
            Лицензии компонентов
          </a>
          <a className="link" href="/engine/COPYING.txt" target="_blank" rel="noreferrer">
            Лицензия Stockfish
          </a>
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
