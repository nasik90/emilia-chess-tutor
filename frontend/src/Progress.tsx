import { useState } from 'react'
import { Check, ChevronDown, CalendarDays, Lightbulb, Repeat2, Target, Download } from 'lucide-react'
import { group, replay, independent, correct, localDate, san, timeLabel } from './core'
import type { Attempt, Lesson } from './core'

function exportLog(history: Attempt[]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' }),
  )
  a.download = 'training-history.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function Progress({
  lessons,
  history,
  train,
}: {
  lessons: Lesson[]
  history: Attempt[]
  train: () => void
}) {
  const past = group(history)
  const firsts = Array.from(past.values()).map((tries) => tries[0])
  const repeats = history.filter((a) => past.get(a.lesson)![0] !== a)
  const [filter, pick] = useState(0),
    [limit, extend] = useState(12)
  const rows = [history, firsts, repeats, history.filter((a) => !correct(a) || a.hinted)][filter]
    .slice()
    .reverse()
  const skills = [...new Set(lessons.map((l) => l.skill))]
  return (
    <>
      <div className="heading">
        <h1>Прогресс</h1>
        {history.length > 0 && (
          <button className="soft" onClick={() => exportLog(history)}>
            <Download />
            Скачать историю
          </button>
        )}
      </div>
      {!history.length ? (
        <div className="card empty">
          <img src="/coach.webp" alt="" />
          <div>
            <h2>Пока нет попыток</h2>
            <p>Здесь появятся первые решения, повторы, время на раздумье и ход рассуждений.</p>
            <button className="primary" onClick={train}>
              К тренировке
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="metrics">
            {(
              [
                [CalendarDays, 'Позиций пройдено', firsts.length + ' / ' + lessons.length],
                [
                  Target,
                  'Сразу без подсказки',
                  firsts.filter(independent).length + ' / ' + firsts.length,
                ],
                [
                  Repeat2,
                  'Верно при повторе',
                  repeats.length ? repeats.filter(correct).length + ' / ' + repeats.length : '—',
                ],
                [
                  Lightbulb,
                  'С подсказкой',
                  history.filter((a) => a.hinted).length + ' / ' + history.length,
                ],
              ] as const
            ).map(([Icon, title, value]) => (
              <div className="card metric" key={title}>
                <Icon />
                <b>{value}</b>
                <span>{title}</span>
              </div>
            ))}
          </div>
          <div className="reports">
            <article className="card pad">
              <h2>Навыки</h2>
              <p className="muted small">
                Верная идея и ход с первой попытки без подсказки. В знаменателе — число новых позиций по
                теме.
              </p>
              {skills.map((skill) => {
                const tries = firsts.filter(
                  (a) => lessons.find((l) => l.id === a.lesson)?.skill === skill,
                )
                const wins = tries.filter(independent).length
                return (
                  <div key={skill} className="skill">
                    <div className="spread">
                      <b>{skill}</b>
                      <span>{tries.length ? wins + ' из ' + tries.length : 'Ещё нет попыток'}</span>
                    </div>
                    <div>
                      <i style={{ width: (100 * wins) / (tries.length || 1) + '%' }} />
                    </div>
                  </div>
                )
              })}
            </article>
            <article className="card pad">
              <h2>История решений</h2>
              <div className="filters">
                {['Все', 'Первые', 'Повторы', 'Разобрать'].map((f, i) => (
                  <button
                    key={i}
                    aria-pressed={i === filter}
                    onClick={() => {
                      pick(i)
                      extend(12)
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {rows.slice(0, limit).map((a) => {
                const l = lessons.find((l) => l.id === a.lesson)
                if (!l) return null
                const n = past.get(a.lesson)!.indexOf(a)
                return (
                  <details key={a.id}>
                    <summary>
                      <span className={'round ' + (correct(a) ? 'yes' : 'no')}>
                        {correct(a) ? <Check /> : <Repeat2 />}
                      </span>
                      <div>
                        <b>
                          {l.skill} · № {lessons.indexOf(l) + 1}
                        </b>
                        <small>
                          {localDate(a.at)} · {n ? 'Повтор ' + n : 'Впервые'}
                        </small>
                      </div>
                      {a.hinted && <Lightbulb className="gold" />}
                      <time>{timeLabel(a.seconds)}</time>
                      <ChevronDown />
                    </summary>
                    <div className="details">
                      <b>{l.question}</b>
                      <p>
                        {l.choices[a.answer]} — {a.ideaOK ? 'верно' : 'стоит разобрать'}.
                      </p>
                      <p>
                        Ход <b>{san(l.fen, a.move)}</b> —{' '}
                        {a.moveOK ? 'по заданию' : 'вне учебного варианта'}.{' '}
                        {a.hinted ? 'С подсказкой.' : 'Без подсказки.'}
                      </p>
                      {a.prediction && (
                        <p>Прогноз ответа — {replay(l.fen, [a.move, a.prediction])[2].san}</p>
                      )}
                      {a.note && <blockquote>{a.note}</blockquote>}
                    </div>
                  </details>
                )
              })}
              {!rows.length && <p className="muted">Таких попыток пока нет.</p>}
              {rows.length > limit && (
                <button className="soft wide" onClick={() => extend(limit + 12)}>
                  Показать ещё
                </button>
              )}
            </article>
          </div>
        </>
      )}
    </>
  )
}
