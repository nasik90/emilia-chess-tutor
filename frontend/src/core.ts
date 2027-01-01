import { Chess, DEFAULT_POSITION } from 'chess.js'
import type { Color } from 'chess.js'
export type Lesson = {
  id: string
  skill: string
  fen: string
  last: string
  question: string
  choices: string[]
  hint: string
  goal: string
}
export type Attempt = {
  id: string
  lesson: string
  answer: number
  move: string
  prediction: string
  note: string
  hinted: boolean
  seconds: number
  at: string
  ideaOK: boolean
  moveOK: boolean
}
export type Review = {
  attempt: Attempt
  solution: { answer: number; moves: string[]; line: string[]; why: string }
}
export type Course = { lessons: Lesson[]; ai: boolean }
export type SavedGame = { id: string; title: string; side: Color; moves: string[] }
export type Duel = { fen: string; last: string; title: string }
export const start = DEFAULT_POSITION
export const correct = (a: Attempt) => a.ideaOK && a.moveOK
export const independent = (a: Attempt) => correct(a) && !a.hinted
export function group(history: Attempt[]) {
  const map = new Map<string, Attempt[]>()
  for (const a of history) {
    if (!map.has(a.lesson)) map.set(a.lesson, [])
    map.get(a.lesson)!.push(a)
  }
  return map
}
// Reserve at most two places for difficult positions, keep new examples varied.
// No immediately repeated exercise unless the whole course has been visited.
export function plan(lessons: Lesson[], history: Attempt[], first?: Lesson) {
  const past = group(history)
  const recent = new Set(history.slice(-4).map((a) => a.lesson))
  const struggled = lessons.filter((l) => past.has(l.id) && !independent(past.get(l.id)!.at(-1)!))
  const weakSkills = new Set(struggled.map((l) => l.skill))
  const time = (l: Lesson) => past.get(l.id)?.at(-1)?.at ?? ''
  const oldest = (a: Lesson, b: Lesson) => time(a).localeCompare(time(b))
  const fresh = lessons
    .filter((l) => !past.has(l.id))
    .sort((a, b) => Number(weakSkills.has(b.skill)) - Number(weakSkills.has(a.skill)))
  const due = struggled
    .filter((l) => !recent.has(l.id))
    .sort(oldest)
    .slice(0, 2)
  const next = [
    ...(first ? [first] : []),
    ...fresh.slice(0, 1),
    ...due,
    ...fresh,
    ...struggled.sort(oldest),
    ...[...lessons].sort(oldest),
  ]
  return [...new Set(next.map((l) => l.id))].slice(0, 5).map((id) => lessons.find((l) => l.id === id)!)
}
export function timeLabel(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => n.toString().padStart(2, '0')).join(':')
}
export function apply(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}
export function replay(fen: string, moves: string[]) {
  const chess = new Chess(fen)
  const trajectory = [{ fen: chess.fen(), last: '', san: '' }]
  for (const uci of moves) {
    const san = apply(chess, uci).san
    trajectory.push({ fen: chess.fen(), last: uci, san })
  }
  return trajectory
}
export function san(fen: string, uci: string) {
  return apply(new Chess(fen), uci).san
}
export function parsePGN(text: string) {
  if (text.length > 100000 || !text.trim()) throw Error('Вставь одну партию объёмом до 100 КБ.')
  const c = new Chess()
  try {
    c.loadPgn(text.replace(/^\uFEFF/, '').trim())
  } catch {
    throw Error('Не удалось прочитать PGN. Проверь ходы и оставь одну партию.')
  }
  const moves = c.history({ verbose: true })
  if (!moves.length || moves.length > 600) throw Error('Нужна партия от 1 до 600 полуходов.')
  if (moves[0].before !== start) throw Error('Нужна партия из стандартной начальной позиции.')
  return moves.map((m) => m.lan)
}
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Chess-Tutor': '1' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({ error: 'Сервер не ответил. Проверь соединение.' }))
  if (!res.ok || data.error) throw Error(data.error || 'Ошибка сервера')
  return data as T
}
export function describe(e: unknown) {
  return e instanceof Error && e.name !== 'TypeError'
    ? e.message
    : 'Сервер недоступен. Проверь подключение.'
}
export function localDate(at: string) {
  return new Date(at).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
