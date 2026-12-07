import type { Plan, Problem } from '../api/types'
import { carColor } from './colors'
import { staticMapUrl } from './export'
import { fmtTime } from './time'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('地图图片加载失败'))
    img.src = src
  })
}

/** Render the static map plus a per-car list into one PNG for the group chat. */
export async function planImage(problem: Problem, plan: Plan, key: string, title: string, roads: Record<string, string> = {}): Promise<Blob> {
  const W = 1080
  const pad = 48
  const req = Object.fromEntries(problem.requests.map((r) => [r.id, r]))
  const cars = problem.drivers
    .map((d, i) => ({ d, i, r: plan.routes.find((x) => x.driver_id === d.id) }))
    .filter((c) => c.r && c.r.request_ids.length)
  const lineH = 52
  const listH = pad + 70 + cars.reduce((h, c) => h + lineH * (c.r!.request_ids.length + 1) + 28, 0) + pad
  const map = await loadImage(staticMapUrl(problem, plan, key, roads))
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = W + listH
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, canvas.height)
  ctx.drawImage(map, 0, 0, W, W)

  const font = (size: number, weight = 400) => `${weight} ${size}px "PingFang SC", "Noto Sans CJK SC", sans-serif`
  let y = W + pad + 40
  ctx.fillStyle = '#1b2432'
  ctx.font = font(40, 600)
  ctx.fillText(title, pad, y)
  y += 40
  for (const { d, i, r } of cars) {
    y += lineH
    ctx.fillStyle = carColor(i)
    ctx.beginPath()
    ctx.arc(pad + 12, y - 12, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1b2432'
    ctx.font = font(34, 600)
    ctx.fillText(`${d.person.name}  ${fmtTime(r!.depart_at)} 出发`, pad + 40, y)
    ctx.font = font(32)
    for (const id of r!.request_ids) {
      y += lineH
      ctx.fillStyle = '#1b2432'
      ctx.fillText(req[id]?.person.name ?? id, pad + 40, y)
      ctx.fillStyle = '#667085'
      ctx.fillText(fmtTime(r!.etas[id]), W - pad - 100, y)
    }
    y += 28
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片生成失败'))), 'image/png'))
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
