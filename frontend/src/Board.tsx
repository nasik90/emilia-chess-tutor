import { useLayoutEffect, useRef, useState, useMemo, useEffect } from 'react'
import { Chess } from 'chess.js'
import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { Key, Dests } from '@lichess-org/chessground/types'
import { ArrowDownUp, X } from 'lucide-react'
import type { ReactNode } from 'react'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'

export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="dialogBody">
        <div className="spread">
          <h2>{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

export function Board({
  fen,
  last,
  side,
  move,
  children,
  overlay,
}: {
  fen: string
  last?: string
  side: string
  move?: (m: string) => void
  children?: ReactNode
  overlay?: ReactNode
}) {
  const host = useRef<HTMLDivElement>(null),
    board = useRef<Api | null>(null)
  const [flipped, flip] = useState(false),
    [promotion, promote] = useState('')
  const chess = useMemo(() => new Chess(fen), [fen])
  const live = useRef(move)
  live.current = move
  const enabled = Boolean(move) && !chess.isGameOver()
  useLayoutEffect(() => {
    const api = Chessground(host.current!, {
      coordinates: false,
      premovable: { enabled: false },
      drawable: { enabled: false },
      animation: { duration: 170 },
      blockTouchScroll: true,
    })
    board.current = api
    return () => {
      api.destroy()
      board.current = null
    }
  }, [])
  const white = (side === 'w') !== flipped
  useLayoutEffect(() => {
    const cg = board.current!
    const dests: Dests = new Map()
    if (enabled)
      for (const m of chess.moves({ verbose: true })) {
        const targets = dests.get(m.from) ?? []
        if (!targets.includes(m.to)) targets.push(m.to)
        dests.set(m.from, targets)
      }
    const turn = chess.turn() === 'w' ? 'white' : 'black'
    cg.cancelMove()
    cg.set({
      fen,
      orientation: white ? 'white' : 'black',
      turnColor: turn,
      check: chess.inCheck(),
      lastMove: last ? ([last.slice(0, 2), last.slice(2, 4)] as Key[]) : undefined,
      movable: {
        color: enabled ? turn : undefined,
        free: false,
        dests,
        rookCastle: false,
        events: {
          after: (from, to) => {
            if (chess.get(from as import('chess.js').Square)?.type === 'p' && /[18]$/.test(to)) {
              cg.set({ fen })
              promote(from + to)
              return
            }
            live.current?.(from + to)
          },
        },
      },
    })
  }, [fen, last, white, enabled, chess, promotion])
  return (
    <section className="boardFrame">
      <div className="chessArea">
        <div className="checker" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <i
              key={i}
              style={{
                gridColumn: (i % 4) * 2 + 2 - (Math.floor(i / 4) % 2),
                gridRow: Math.floor(i / 4) + 1,
              }}
            />
          ))}
        </div>
        <div className="board" ref={host} aria-label="Шахматная доска" />
        {Array.from(white ? 'abcdefgh' : 'hgfedcba').map((file, i) => (
          <span
            key={file}
            className={'coord file c' + (i % 2)}
            style={{ right: (7 - i) * 12.5 + 0.65 + '%' }}
          >
            {file}
          </span>
        ))}
        {Array.from(white ? '87654321' : '12345678').map((rank, i) => (
          <span
            key={rank}
            className={'coord rank c' + (1 - (i % 2))}
            style={{ top: i * 12.5 + 0.45 + '%' }}
          >
            {rank}
          </span>
        ))}
        {overlay}
      </div>
      <div className="boardBar">
        <span className="turn">
          <i className={chess.turn()} />
          {chess.isCheckmate()
            ? 'Мат'
            : chess.isDraw()
              ? 'Ничья'
              : chess.turn() === 'w'
                ? 'Ход белых'
                : 'Ход чёрных'}
        </span>
        {children}
        <button
          className="icon"
          title="Перевернуть доску"
          aria-label="Перевернуть доску"
          onClick={() => flip(!flipped)}
        >
          <ArrowDownUp />
        </button>
      </div>
      {promotion && (
        <Modal title="Преврати пешку" close={() => promote('')}>
          <div className="promote">
            {['Ферзь', 'Ладья', 'Слон', 'Конь'].map((name, i) => (
              <button
                className="soft"
                key={name}
                onClick={() => {
                  live.current?.(promotion + 'qrbn'[i])
                  promote('')
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </section>
  )
}
