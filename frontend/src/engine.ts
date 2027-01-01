// One instance per active analysis. Disposing it on navigation also cancels
// any pending search without letting a late bestmove affect the next board.
export type Analysis = { best: string; score: number; mate?: number; pv: string[] }
export class Engine {
  private worker = new Worker('/engine/stockfish-19-lite-single.js')
  private cancel?: () => void
  private initialized = false
  private dead = false
  close() {
    this.dead = true
    this.cancel?.()
    this.worker.terminate()
  }
  async search(fen: string, depth = 12, skill = 20): Promise<Analysis> {
    if (this.dead || this.cancel) throw Error('Заверши текущий расчёт.')
    return new Promise<Analysis>((resolve, reject) => {
      let bestLine: Analysis | undefined
      const timeout = setTimeout(() => fail('Движок не успел ответить. Попробуй ещё раз.'), 25000)
      const clean = () => {
        this.worker.onmessage = null
        this.worker.onerror = null
        clearTimeout(timeout)
        this.cancel = undefined
      }
      const fail = (msg: string) => {
        clean()
        this.dead = true
        this.worker.terminate()
        reject(Error(msg))
      }
      this.cancel = () => fail('Анализ остановлен.')
      this.worker.onerror = () => fail('Не удалось загрузить Stockfish. Проверь поддержку WebAssembly.')
      const send = (cmd: string) => this.worker.postMessage(cmd)
      const prepare = () => {
        send('setoption name Skill Level value ' + skill)
        send('isready')
      }
      this.worker.onmessage = (e) => {
        const line = String(e.data)
        if (line === 'uciok') {
          this.initialized = true
          send('setoption name Hash value 16')
          prepare()
        } else if (line === 'readyok') {
          send('position fen ' + fen)
          send('go depth ' + depth)
        } else if (line.startsWith('info ') && line.includes(' pv ')) {
          const match = line.match(/score (cp|mate) (-?\d+)/)
          if (!match || /multipv [2-9]/.test(line)) return
          const n = Number(match[2]),
            mate = match[1] === 'mate' ? n : undefined
          bestLine = {
            best: '',
            score: mate === undefined ? n : Math.sign(n) * (100000 - Math.abs(n)),
            mate,
            pv: line.split(' pv ')[1].trim().split(/\s+/),
          }
        } else if (line.startsWith('bestmove ')) {
          const best = line.split(' ')[1]
          if (!bestLine || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(best))
            return fail('В этой позиции нет продолжения.')
          clean()
          resolve({ ...bestLine, best })
        }
      }
      if (!this.initialized) send('uci')
      else prepare()
    })
  }
}
