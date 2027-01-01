import { useEffect, useRef, useState, useMemo } from 'react'
import { Chess, type Color } from 'chess.js'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Upload,
  Trash2,
  FilePlus2,
  RotateCcw,
  Search,
  Check,
  Undo2,
  X,
  BookOpen,
  ArrowRight,
} from 'lucide-react'
import { Board, Modal } from './Board'
import { api, apply, describe, parsePGN, replay, san, start } from './core'
import type { Duel, SavedGame } from './core'
import { Engine } from './engine'

function ImportGame({ close, add }: { close: () => void; add: (g: SavedGame) => void }) {
  const [pgn, setPGN] = useState(''),
    [name, title] = useState(''),
    [side, color] = useState<Color>('w'),
    [error, showError] = useState(''),
    [busy, wait] = useState(false)
  const upload = async () => {
    wait(true)
    showError('')
    try {
      const moves = parsePGN(pgn)
      const game = await api<SavedGame>('games', {
        id: crypto.randomUUID(),
        title: name.trim() || 'Партия от ' + new Date().toLocaleDateString('ru-RU'),
        side,
        moves,
      })
      add(game)
    } catch (e) {
      showError(describe(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title="Добавить партию" close={close}>
      <p className="muted">
        Загрузи одну завершённую партию из начальной позиции. Сохранятся ходы, название и твой цвет.
        Имена из PGN и комментарии останутся в браузере.
      </p>
      <div className="field">
        <label htmlFor="title">Название</label>
        <input
          id="title"
          value={name}
          onChange={(e) => title(e.target.value)}
          placeholder="Например, воскресный турнир"
          maxLength={80}
        />
      </div>
      <div className="segment">
        {(['w', 'b'] as const).map((s) => (
          <button key={s} onClick={() => color(s)} aria-pressed={side === s}>
            <i className={s} />
            {s === 'b' ? 'Я за чёрных' : 'Я за белых'}
          </button>
        ))}
      </div>
      <label className="pgnFile">
        <Upload />
        Выбрать файл PGN
        <input
          type="file"
          accept=".pgn,.txt"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (f.size > 100000) {
              showError('Выбери файл до 100 КБ.')
              return
            }
            try {
              setPGN(await f.text())
              showError('')
            } catch {
              showError('Не удалось открыть файл.')
            }
          }}
        />
      </label>
      <textarea
        rows={5}
        maxLength={100000}
        placeholder="Или вставь ходы сюда: 1. e4 e5 2. Nf3 Nc6 …"
        value={pgn}
        onChange={(e) => setPGN(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <button className="primary wide" disabled={busy || !pgn.trim()} onClick={upload}>
        <Check />
        Сохранить партию
      </button>
    </Modal>
  )
}

export function Games({ play }: { play: (d: Duel) => void }) {
  const [games, setGames] = useState<SavedGame[]>([]),
    [loading, load] = useState(true),
    [error, report] = useState('')
  const [game, open] = useState<SavedGame>(),
    [adding, toggle] = useState(false),
    [remove, confirm] = useState<SavedGame>()
  useEffect(() => {
    api<SavedGame[]>('games')
      .then(setGames)
      .catch((e) => report(describe(e)))
      .finally(() => load(false))
  }, [])
  const erase = async () => {
    if (!remove) return
    try {
      await api('games/' + remove.id, undefined, undefined, 'DELETE')
      setGames(games.filter((g) => g.id !== remove.id))
    } catch (e) {
      report(describe(e))
    }
    confirm(undefined)
  }
  if (game) return <GameView game={game} close={() => open(undefined)} play={play} />
  return (
    <>
      <div className="heading">
        <h1>Мои партии</h1>
        <button className="primary" onClick={() => toggle(true)} disabled={loading}>
          <FilePlus2 />
          Добавить PGN
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p>Загружаю партии…</p>
      ) : games.length ? (
        <div className="games">
          {games.map((g) => (
            <article className="card gameRow" key={g.id}>
              <button className="rowOpen" onClick={() => open(g)}>
                <div className="tile">
                  <BookOpen />
                </div>
                <div>
                  <h3>{g.title}</h3>
                  <span>
                    {g.side === 'w' ? 'Белые' : 'Чёрные'} · Ходов в партии:{' '}
                    {Math.ceil(g.moves.length / 2)}
                  </span>
                </div>
                <ChevronRight />
              </button>
              <button className="icon" aria-label="Удалить партию" onClick={() => confirm(g)}>
                <Trash2 />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="card empty">
          <img src="/coach.webp" alt="" />
          <div>
            <h2>Переиграем важный момент?</h2>
            <p>
              Добавь партию из турнира. Я помогу найти ход, после которого позиция стала сложнее. Оттуда
              можно сыграть ещё раз против Stockfish.
            </p>
            <button className="primary" onClick={() => toggle(true)}>
              <Upload />
              Загрузить партию
            </button>
          </div>
        </div>
      )}
      {adding && (
        <ImportGame
          close={() => toggle(false)}
          add={(g) => {
            setGames([g, ...games])
            open(g)
            toggle(false)
          }}
        />
      )}
      {remove && (
        <Modal title="Удалить партию?" close={() => confirm(undefined)}>
          <p>«{remove.title}» исчезнет из списка. Это действие нельзя отменить.</p>
          <div className="actions">
            <button className="soft" onClick={() => confirm(undefined)}>
              Отмена
            </button>
            <button className="danger" onClick={erase}>
              Удалить
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function GameView({
  game,
  close,
  play,
}: {
  game: SavedGame
  close: () => void
  play: (d: Duel) => void
}) {
  const records = useMemo(() => replay(start, game.moves), [game])
  const [cursor, go] = useState(0),
    [work, setWork] = useState(''),
    [message, notify] = useState('')
  const [hint, showHint] = useState('')
  const running = useRef<Engine | null>(null)
  const active = records[cursor]
  const over = new Chess(active.fen).isGameOver()
  useEffect(
    () => () => {
      running.current?.close()
      running.current = null
    },
    [],
  )
  const navigate = (n: number) => {
    go(n)
    showHint('')
    notify('')
  }
  async function scan(single = false) {
    if (running.current) return
    let engine: Engine | undefined
    try {
      engine = new Engine()
      running.current = engine
      showHint('')
      notify('')
      if (single) {
        setWork('Ищу ход…')
        const r = await engine.search(active.fen, 14)
        showHint('Stockfish предлагает ' + san(active.fen, r.best))
      } else {
        let loss = -1,
          ply = -1
        for (let i = game.side === 'w' ? 0 : 1; i < game.moves.length; i += 2) {
          setWork(`Проверяю ход ${1 + Math.floor(i / 2)} из ${Math.ceil(game.moves.length / 2)}`)
          const before = await engine.search(records[i].fen, 10)
          if (before.best === game.moves[i]) continue
          const after = new Chess(records[i + 1].fen)
          const result = after.isCheckmate()
            ? -100000
            : after.isDraw()
              ? 0
              : (await engine.search(after.fen(), 10)).score
          const clamp = (score: number) => Math.max(-1500, Math.min(1500, score))
          const diff = clamp(before.score) - clamp(-result)
          if (diff > loss) {
            loss = diff
            ply = i
          }
        }
        if (ply >= 0 && loss >= 90) {
          go(ply)
          notify(
            `Попробуй переиграть ход ${1 + Math.floor(ply / 2)}. Здесь Stockfish на небольшой глубине заметил самое большое ухудшение за твою сторону.`,
          )
        } else
          notify(
            'На небольшой глубине заметных потерь не нашлось. Выбери интересный момент самостоятельно.',
          )
      }
    } catch (e) {
      if (!engine || running.current === engine) notify(describe(e))
    } finally {
      if (engine && running.current === engine) {
        engine.close()
        running.current = null
        setWork('')
      }
    }
  }
  return (
    <>
      <div className="heading">
        <button className="link" onClick={close}>
          <ArrowLeft />
          Все партии
        </button>
        <h2>{game.title}</h2>
      </div>
      <div className="layout">
        <Board {...active} side={game.side}>
          <div className="reviewNav">
            {(
              [
                [0, ChevronsLeft, 'В начало'],
                [cursor - 1, ChevronLeft, 'Назад'],
                [cursor + 1, ChevronRight, 'Вперёд'],
                [records.length - 1, ChevronsRight, 'В конец'],
              ] as const
            ).map(([n, Icon, label]) => (
              <button
                key={String(label)}
                className="icon"
                aria-label={String(label)}
                disabled={
                  (+n <= 0 && cursor === 0) ||
                  (+n >= records.length - 1 && cursor === records.length - 1) ||
                  !!work
                }
                onClick={() => navigate(+n)}
              >
                <Icon />
              </button>
            ))}
          </div>
        </Board>
        <section className="card pad">
          <h2>Разбор партии</h2>
          <p className="muted">
            Твой цвет — {game.side === 'w' ? 'белые' : 'чёрные'}. Выбери ход или запусти поиск по
            партии.
          </p>
          {work ? (
            <button
              className="soft wide"
              onClick={() => {
                running.current?.close()
                running.current = null
                setWork('')
              }}
            >
              {work} <X />
            </button>
          ) : (
            <button className="soft wide" onClick={() => scan()}>
              <Search />
              Найти трудный момент
            </button>
          )}
          {message && <aside className="hintText">{message}</aside>}
          <div className="notation">
            {records.map((m, i) => (
              <button
                className={cursor === i ? 'active' : ''}
                key={i}
                disabled={!!work}
                onClick={() => navigate(i)}
              >
                {!i ? 'Старт' : (i % 2 ? (i + 1) / 2 + '. ' : '') + m.san}
              </button>
            ))}
          </div>
          {hint && <p>{hint}</p>}
          <div className="actions">
            <button className="link" disabled={over || !!work} onClick={() => scan(true)}>
              Подсказка
            </button>
            <button
              className="primary"
              disabled={over || !!work}
              onClick={() => play({ ...active, title: game.title })}
            >
              Доиграть <ArrowRight />
            </button>
          </div>
          {!over && (
            <p className="muted small">
              Играть за сторону, чей сейчас ход. Движок работает на этом устройстве.
            </p>
          )}
        </section>
      </div>
    </>
  )
}

export function PlayGame({ duel, close }: { duel: Duel; close: () => void }) {
  const [level, setLevel] = useState(4)
  const [moves, change] = useState<string[]>([]),
    [error, report] = useState('')
  const [again, refresh] = useState(0)
  const game = useMemo(() => {
    const c = new Chess(duel.fen)
    for (const m of moves) apply(c, m)
    return c
  }, [duel, moves])
  const side = duel.fen.split(' ')[1],
    over = game.isGameOver()
  const thinking = game.turn() !== side && !over
  useEffect(() => {
    if (!thinking) return
    let live = true,
      e: Engine | undefined
    async function think() {
      report('')
      try {
        e = new Engine()
        const { best } = await e.search(game.fen(), level === 0 ? 5 : level === 4 ? 8 : 13, level)
        if (live) {
          san(game.fen(), best)
          change((ms) => [...ms, best])
        }
      } catch (err) {
        if (live) report(describe(err))
      }
    }
    think()
    return () => {
      live = false
      e?.close()
    }
  }, [game, level, thinking, again])
  const result = game.isCheckmate()
    ? game.turn() === side
      ? 'Мат. Победил Stockfish'
      : 'Мат. Ты победила!'
    : game.isStalemate()
      ? 'Пат. Ничья'
      : over
        ? 'Ничья'
        : thinking
          ? 'Stockfish думает…'
          : game.isCheck()
            ? 'Шах! Твой ход'
            : 'Твой ход'
  return (
    <>
      <div className="heading">
        <h1>Доигрывание</h1>
        <button className="soft" onClick={close}>
          <ArrowLeft />
          Назад
        </button>
      </div>
      <div className="layout">
        <Board
          fen={game.fen()}
          last={moves.at(-1) ?? duel.last}
          side={side}
          move={!thinking && !over ? (m) => change([...moves, m]) : undefined}
        />
        <div className="card pad">
          <div className="eyebrow">{duel.title}</div>
          <h2>{result}</h2>
          <p>Ты играешь {side === 'w' ? 'белыми' : 'чёрными'} против Stockfish.</p>
          <div className="segment">
            {[0, 4, 16].map((n, i) => (
              <button
                key={n}
                disabled={thinking}
                aria-pressed={n === level}
                onClick={() => setLevel(n)}
              >
                {['Легко', 'Средне', 'Сложно'][i]}
              </button>
            ))}
          </div>
          {error && (
            <p role="alert">
              {error}{' '}
              <button className="link" onClick={() => refresh(again + 1)}>
                Ещё раз
              </button>
            </p>
          )}
          <div className="notation">
            {game.history({ verbose: true }).map((m, i) => (
              <span key={i}>
                {m.color === 'w'
                  ? Math.floor((Number(duel.fen.split(' ')[5]) * 2 + (side === 'b' ? 1 : 0) + i) / 2) +
                    '. '
                  : ''}
                {m.san}
              </span>
            ))}
          </div>
          <div className="actions">
            <button
              className="link"
              disabled={!moves.length}
              onClick={() => {
                report('')
                change([])
              }}
            >
              <RotateCcw />
              Сначала
            </button>
            <button
              className="soft"
              disabled={!moves.length}
              onClick={() => {
                report('')
                change(moves.slice(0, moves.length % 2 ? -1 : -2))
              }}
            >
              <Undo2 />
              Вернуть ход
            </button>
          </div>
          <p className="muted small">Свободная игра не меняет статистику заданий.</p>
        </div>
      </div>
    </>
  )
}
