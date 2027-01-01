import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CornerDownLeft,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Volume2,
  X,
  List,
  RefreshCw,
  MessagesSquare,
} from 'lucide-react'
import { Board, Modal } from './Board'
import { api, correct, describe, group, independent, plan, replay, san, timeLabel } from './core'
import type { Attempt, Course, Lesson, Review, Duel } from './core'
import { Engine } from './engine'

function CoachBanner({ title, read }: { title: string; read: string }) {
  const [speech, setSpeech] = useState(false),
    [error, setError] = useState('')
  useEffect(() => {
    setSpeech(false)
    setError('')
    return () => window.speechSynthesis?.cancel()
  }, [read])
  const speak = () => {
    const synth = window.speechSynthesis
    if (!synth) {
      setError('Браузер не поддерживает чтение вслух.')
      return
    }
    synth.cancel()
    if (speech) {
      setSpeech(false)
      return
    }
    const voice = synth.getVoices().find((v) => v.lang.startsWith('ru') && v.localService)
    if (!voice) {
      setError('Для чтения нужен русский голос, установленный на устройстве.')
      return
    }
    setError('')
    const utterance = new SpeechSynthesisUtterance(
      read.replace(
        /\b[a-h][1-8]\b/g,
        (m) => ['а', 'бэ', 'цэ', 'дэ', 'е', 'эф', 'жэ', 'аш'][m.charCodeAt(0) - 97] + ' ' + m[1],
      ),
    )
    utterance.lang = 'ru-RU'
    utterance.voice = voice
    utterance.rate = 0.93
    utterance.onend = () => setSpeech(false)
    utterance.onerror = (e) => {
      setSpeech(false)
      if (!['interrupted', 'canceled'].includes(e.error)) setError('Не удалось озвучить вопрос.')
    }
    setSpeech(true)
    synth.speak(utterance)
  }
  return (
    <>
      <div className="banner">
        <div className="coachName">Тренер Лис</div>
        <div className="coachStatus">{title}</div>
        <button className="read" title="Прочитать вслух" aria-label="Прочитать вслух" onClick={speak}>
          {speech ? <Pause /> : <Volume2 />}
        </button>
      </div>
      {error && (
        <button className="notice" onClick={() => setError('')}>
          {error}
          <X size={15} />
        </button>
      )}
    </>
  )
}

type Props = { course: Course; history: Attempt[]; save: (a: Attempt) => void; play: (d: Duel) => void }
export function Training({ course, history, save, play }: Props) {
  const [batch, setBatch] = useState(() => plan(course.lessons, history))
  const [index, setIndex] = useState(0),
    [repeat, setRepeat] = useState(0)
  const [done, setDone] = useState<Attempt[]>([])
  const [picker, showPicker] = useState(false)
  const past = group(history)
  const begin = (first?: Lesson) => {
    setBatch(plan(course.lessons, history, first))
    setIndex(0)
    setRepeat(repeat + 1)
    setDone([])
    showPicker(false)
  }
  const l = batch[index]
  const next = () => {
    setIndex(index + 1)
    window.scrollTo(0, 0)
  }
  if (!l)
    return (
      <section className="complete card">
        <img src="/coach.webp" alt="Тренер Лис" />
        <div>
          <h1>Занятие окончено!</h1>
          <p>
            Разобрано позиций: {batch.length}. Самостоятельно с первой попытки в этом занятии:{' '}
            {
              batch.filter((b) => {
                const a = done.find((x) => x.lesson === b.id)
                return a && independent(a)
              }).length
            }
            .
          </p>
          <p>Время за доской — {timeLabel(done.reduce((sum, a) => sum + a.seconds, 0))}</p>
          <button className="primary" onClick={() => begin()}>
            Начать новое занятие <ArrowRight />
          </button>
        </div>
      </section>
    )
  return (
    <>
      <div className="heading">
        <div className="headingLeft">
          <h1>Тренировка</h1>
          <div className="steps">
            <span>
              Позиция {index + 1} из {batch.length}
            </span>
            <div className="track">
              {batch.map((item, k) => (
                <i key={item.id} className={index === k ? 'now' : k < index ? 'before' : ''} />
              ))}
            </div>
          </div>
        </div>
        <button className="soft libraryBtn" onClick={() => showPicker(true)}>
          <List />
          Все позиции
        </button>
      </div>
      <Exercise
        key={l.id + '-' + repeat}
        l={l}
        ai={course.ai}
        again={past.has(l.id)}
        save={(a) => {
          save(a)
          setDone((prev) => [...prev, a])
        }}
        play={play}
        retry={() => setRepeat(repeat + 1)}
        next={next}
        last={index === batch.length - 1}
      />
      {picker && (
        <Modal title="Все позиции" close={() => showPicker(false)}>
          <p className="muted">Выбери, с какой позиции начать новое занятие.</p>
          <div className="positionList">
            {course.lessons.map((t, i) => {
              const a = past.get(t.id)?.at(-1)
              return (
                <button
                  key={t.id}
                  onClick={() => begin(t)}
                  className={a ? (independent(a) ? 'passed' : 'again') : ''}
                >
                  {i + 1}
                  {a && (independent(a) ? <Check /> : <RotateCcw />)}
                </button>
              )
            })}
          </div>
          <div className="legend">
            <span>
              <Check /> Решено без помощи
            </span>
            <span>
              <RotateCcw /> Повторить
            </span>
          </div>
          <button className="soft wide" onClick={() => begin()}>
            <RefreshCw />
            Подобрать занятие
          </button>
        </Modal>
      )}
    </>
  )
}

type ExerciseProps = {
  l: Lesson
  ai: boolean
  again: boolean
  last: boolean
  save: (a: Attempt) => void
  retry: () => void
  next: () => void
  play: (d: Duel) => void
}
function Exercise({ l, ai, again, last, save, retry, next, play }: ExerciseProps) {
  const [idea, choose] = useState<number | null>(null),
    [phase, setPhase] = useState(0)
  const [hint, setHint] = useState(false),
    [hinted, setHinted] = useState(false)
  const [candidate, pick] = useState(''),
    [note, setNote] = useState('')
  const [prediction, predict] = useState(''),
    [mode, view] = useState<'move' | 'prediction' | 'engine'>('move')
  const [engineMove, setEngineMove] = useState('')
  const [review, setReview] = useState<Review>(),
    [cursor, seek] = useState(0)
  const [busy, waiting] = useState(false),
    [error, report] = useState('')
  const [seconds, tick] = useState(0),
    [paused, pause] = useState(false)
  const [own, seeOwn] = useState(false),
    [reply, setReply] = useState('')
  const [chat, talk] = useState(false)
  const [id] = useState(() => crypto.randomUUID())
  const pending = useRef<Record<string, unknown> | null>(null)
  useEffect(() => {
    if (paused || review || busy) return
    const timer = setInterval(() => {
      if (!document.hidden) tick((t) => Math.min(86400, t + 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [paused, review, busy])
  const yourLine = useMemo(() => replay(l.fen, candidate ? [candidate] : []), [l, candidate])
  const line = useMemo(() => replay(l.fen, review?.solution.line ?? []), [l, review])
  const startSide = l.fen.split(' ')[1]
  const actual = yourLine.at(-1)!
  const canReply = !!candidate && !new Chess(actual.fen).isGameOver()
  const response = review
    ? mode === 'prediction'
      ? prediction
      : mode === 'engine'
        ? engineMove
        : ''
    : prediction
  const shown = review && !own ? line[cursor] : response ? replay(actual.fen, [response])[1] : actual
  function resetCandidate() {
    pick('')
    predict('')
  }
  const forecast = prediction ? san(actual.fen, prediction) : ''
  const goToMove = () => {
    view('move')
    seeOwn(true)
  }

  const solution = review?.solution,
    attempt = review?.attempt
  useEffect(() => {
    if (!review || !canReply || engineMove) return
    let engine: Engine | undefined
    let live = true
    setReply('Думаю…')
    async function check() {
      try {
        engine = new Engine()
        const result = await engine.search(yourLine[1].fen)
        if (live) {
          setReply(san(yourLine[1].fen, result.best))
          setEngineMove(result.best)
        }
      } catch {
        if (live) setReply('не удалось загрузить Stockfish')
      }
    }
    check()
    return () => {
      live = false
      engine?.close()
    }
  }, [review, canReply, yourLine, engineMove])
  const submit = async () => {
    if (idea === null || !candidate || busy) return
    waiting(true)
    report('')
    pending.current ??= {
      id,
      lesson: l.id,
      move: candidate,
      answer: idea,
      hinted,
      note,
      prediction,
      seconds,
    }
    try {
      const r = await api<Review>('attempts', pending.current)
      save(r.attempt)
      setReview(r)
      seek(1)
      if (candidate !== r.solution.moves[0]) goToMove()
      setHint(false)
    } catch (e) {
      report(describe(e))
    } finally {
      waiting(false)
    }
  }
  const step = phase === 0 ? 'Сначала подумай' : 'Теперь твой ход'
  const speak = review
    ? review.solution.why
    : phase === 0
      ? l.question + ' ' + l.choices.join('. ')
      : l.goal
  const toggleHint = () => {
    setHint(!hint)
    setHinted(true)
  }
  const interactive = !review && !paused && !busy && !error
  const scrollBoard = () => {
    if (window.innerWidth <= 820)
      document.querySelector('.boardFrame')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  return (
    <div className="layout">
      <Board
        fen={shown.fen}
        side={startSide}
        last={shown.last || l.last}
        move={
          interactive
            ? !candidate
              ? pick
              : phase && canReply && !prediction
                ? predict
                : undefined
            : undefined
        }
        overlay={
          paused ? (
            <div className="overlay">
              <button className="primary" onClick={() => pause(false)}>
                <Play />
                Продолжить
              </button>
            </div>
          ) : undefined
        }
      >
        {review ? (
          <div className="reviewNav">
            <button
              className="icon"
              aria-label="Предыдущий ход"
              disabled={cursor === 0 && !own}
              onClick={() => {
                seeOwn(false)
                seek(own ? 0 : Math.max(0, cursor - 1))
              }}
            >
              <ChevronLeft />
            </button>
            <span>
              {own ? (mode === 'move' ? 'Мой ход' : 'Ответ') : cursor + ' / ' + (line.length - 1)}
            </span>
            <button
              className="icon"
              aria-label="Следующий ход"
              disabled={!own && cursor === line.length - 1}
              onClick={() => {
                seeOwn(false)
                seek(own ? 1 : Math.min(line.length - 1, cursor + 1))
              }}
            >
              <ChevronRight />
            </button>
          </div>
        ) : (
          <>
            {candidate ? (
              <button className="undo" disabled={busy || !!error} onClick={resetCandidate}>
                <RotateCcw />
                {yourLine[1].san}
              </button>
            ) : l.last ? (
              <span className="lastMove">
                {l.last.slice(0, 2)} → {l.last.slice(2, 4)}
              </span>
            ) : null}
            <button
              className="clock"
              aria-label={paused ? 'Продолжить' : 'Пауза'}
              disabled={busy}
              onClick={() => pause(!paused)}
            >
              <Clock3 />
              {timeLabel(seconds)}
              {paused ? <Play /> : <Pause />}
            </button>
          </>
        )}
      </Board>
      <div className="card coach">
        <CoachBanner
          title={review ? 'Разбор позиции' : step}
          read={speak + (hint ? '. ' + l.hint : '')}
        />
        {paused ? (
          <div className="pad paused">
            <h2>Пауза</h2>
            <button className="primary" onClick={() => pause(false)}>
              Продолжить
            </button>
          </div>
        ) : !review ? (
          <div className="pad exercise">
            <div className="eyebrow">
              <span>Шаг {phase + 1} из 2</span>
              {again && (
                <span className="repeat">
                  <RotateCcw /> Повторение
                </span>
              )}
            </div>
            {phase === 0 ? (
              <>
                <h2>{l.question}</h2>
                <div className="answers" role="group" aria-label="Варианты ответа">
                  {l.choices.map((choice, i) => (
                    <button key={i} aria-pressed={idea === i} onClick={() => choose(i)}>
                      <i>{'АБВ'[i]}</i>
                      <span>{choice}</span>
                      {idea === i && <Check />}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2>{l.goal}</h2>
                <div className="moveBox">
                  {candidate ? (
                    <>
                      <span>
                        Твой ход <b>{yourLine[1].san}</b>
                      </span>
                      <button
                        className="link"
                        disabled={busy || !!error}
                        onClick={() => {
                          resetCandidate()
                          scrollBoard()
                        }}
                      >
                        <RotateCcw />
                        Изменить
                      </button>
                    </>
                  ) : (
                    <span>Выбери фигуру на доске и укажи поле.</span>
                  )}
                </div>
                {canReply && (
                  <div className="forecast">
                    {prediction ? (
                      <>
                        <span>
                          Твой прогноз — <b>{forecast}</b>
                        </span>{' '}
                        <button className="link" disabled={busy || !!error} onClick={() => predict('')}>
                          Изменить ответ
                        </button>
                      </>
                    ) : (
                      <span>Как может ответить соперник? Попробуй сделать за него ход на доске.</span>
                    )}
                  </div>
                )}
                <label className="note">
                  Почему ты выбрала этот ход?
                  <textarea
                    maxLength={600}
                    rows={2}
                    placeholder="Можешь записать свои мысли…"
                    value={note}
                    disabled={busy || !!error}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                {!error && (
                  <button
                    disabled={busy}
                    className="link back"
                    onClick={() => {
                      predict('')
                      setPhase(0)
                    }}
                  >
                    <ArrowLeft />
                    Вернуться к вопросу
                  </button>
                )}
              </>
            )}
            {hint && (
              <aside className="hintText">
                <Lightbulb />
                {l.hint}
              </aside>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button
                className={'hint' + (hint ? ' active' : '')}
                disabled={busy || !!error}
                onClick={toggleHint}
              >
                <Lightbulb />
                {hint ? 'Скрыть' : 'Подсказка'}
              </button>
              <button
                className="primary"
                disabled={idea === null || (phase === 1 && (!candidate || busy))}
                onClick={() => {
                  if (!phase) {
                    setHint(false)
                    setPhase(1)
                    scrollBoard()
                  } else submit()
                }}
              >
                {!phase ? 'К ходу' : busy ? 'Сохраняю…' : error ? 'Повторить' : 'Проверить'}
                <ArrowRight />
              </button>
            </div>
          </div>
        ) : (
          attempt &&
          solution && (
            <div className="pad review">
              <div className="eyebrow">
                {l.skill} · {timeLabel(attempt.seconds)}
                {attempt.hinted ? ' · С подсказкой' : ''}
              </div>
              <h2>
                {correct(attempt)
                  ? 'Отлично получилось!'
                  : attempt.moveOK
                    ? 'Ход верный. Проверим идею'
                    : attempt.ideaOK
                      ? 'Идея верная! Разберём ход'
                      : 'Посмотрим вместе'}
              </h2>
              {!attempt.ideaOK && (
                <p>
                  Верный ответ — <strong>{l.choices[solution.answer]}</strong>.
                </p>
              )}
              <p>{solution.why}</p>
              <div className="line">
                <button className={own && mode === 'move' ? 'active' : ''} onClick={goToMove}>
                  Мой ход · {yourLine[1].san}
                </button>
                {line.map((m, i) => (
                  <button
                    key={i}
                    aria-label={i ? 'Разбор ' + m.san : 'Исходная позиция'}
                    className={!own && cursor === i ? 'active' : ''}
                    onClick={() => {
                      seeOwn(false)
                      seek(i)
                      scrollBoard()
                    }}
                  >
                    {i ? m.san : <CornerDownLeft />}
                  </button>
                ))}
              </div>
              {canReply && (
                <div className="forecast">
                  {prediction && (
                    <button
                      className="link"
                      onClick={() => {
                        seeOwn(true)
                        view('prediction')
                        scrollBoard()
                      }}
                    >
                      Твой прогноз · {forecast}
                    </button>
                  )}
                  {engineMove ? (
                    <button
                      className="link"
                      onClick={() => {
                        view('engine')
                        seeOwn(true)
                        scrollBoard()
                      }}
                    >
                      Ответ Stockfish · {reply}
                    </button>
                  ) : (
                    reply
                  )}
                  {prediction && engineMove && (
                    <small>
                      {prediction === engineMove
                        ? 'Ты предвидела ответ движка!'
                        : 'Сравни оба хода на доске. У соперника может быть несколько хороших ответов.'}
                    </small>
                  )}
                </div>
              )}
              {own && !attempt.moveOK && (
                <small>Твой ход не входит в учебный вариант. Проверь его в игре с компьютером.</small>
              )}
              <div className="reviewTools">
                <button className="link" onClick={retry}>
                  <RotateCcw />
                  Повторить
                </button>
                <button
                  className="link"
                  onClick={() => play({ fen: l.fen, last: l.last, title: 'Позиция из занятия' })}
                >
                  <Play />
                  Доиграть
                </button>
                {ai && (
                  <button className="link" onClick={() => talk(true)}>
                    <MessagesSquare />
                    Спросить
                  </button>
                )}
              </div>
              <button className="primary wide" onClick={next}>
                {last ? 'Завершить занятие' : 'Следующая позиция'}
                <ArrowRight />
              </button>
              {chat && <Chat id={id} close={() => talk(false)} />}
            </div>
          )
        )}
      </div>
    </div>
  )
}
function Chat({ id, close }: { id: string; close: () => void }) {
  const [text, write] = useState(''),
    [log, append] = useState<{ q: string; r: string }[]>([]),
    [pending, wait] = useState(false),
    [error, showError] = useState('')
  const ask = async () => {
    if (!text.trim() || pending) return
    wait(true)
    showError('')
    try {
      const r = await api<{ reply: string }>('coach', {
        id,
        questions: [...log.map((x) => x.q).slice(-3), text],
      })
      append([...log, { q: text, r: r.reply }])
      write('')
    } catch (e) {
      showError(describe(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title="Спросить тренера" close={close}>
      <p className="muted">
        <ShieldCheck size={18} /> Вопросы и позиция отправляются настроенной модели. Не указывай имя и
        личные данные. Модель может ошибаться.
      </p>
      {log.map(({ q, r }, i) => (
        <div className="dialogTurn" key={i}>
          <strong>{q}</strong>
          <p>{r}</p>
        </div>
      ))}
      <textarea
        autoFocus
        maxLength={350}
        disabled={pending}
        placeholder="Что тебе непонятно в разборе?"
        value={text}
        onChange={(e) => write(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <button className="primary wide" disabled={!text.trim() || pending} onClick={ask}>
        {pending ? 'Думаю…' : 'Спросить'}
        <Send />
      </button>
    </Modal>
  )
}
