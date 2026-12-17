import { desktopCopy } from '@/custom/desktop-copy'
import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { readOrigin } from './return-point'
import {
  allViews,
  currentLocation,
  samePlace,
  visitDeskLocation,
  type WindowView
} from './desk-navigation'
import type { DeskTask } from '../../../shared/window-ownership/desktop-tools'

export function useViews() {
  const [views, setViews] = useState<WindowView[]>()
  const [error, setError] = useState(false)
  useEffect(() => {
    let dead = false
    const timer = setTimeout(
      () => {
        void allViews()
          .then((result) => {
            if (!dead) {
              setViews(result)
              setError(result.some((row) => !row.view))
            }
          })
          .catch(() => {
            if (!dead) {
              setViews([])
              setError(true)
            }
          })
      },
      views ? 3000 : 0
    )
    return () => {
      dead = true
      clearTimeout(timer)
    }
  }, [views])
  return { views, error }
}

function waiting(tasks: DeskTask[]) {
  return tasks.filter((t) => t.bucket === 'attention').sort((a, b) => a.since - b.since)
}
let jumping = false
export async function nextTask() {
  if (jumping) {
    return
  }
  jumping = true
  try {
    const current = currentLocation()
    const views = await allViews()
    if (!samePlace(current, currentLocation()) && current) {
      toast.info(desktopCopy('changed'))
      return
    }
    const tasks = waiting(views.flatMap((row) => row.view?.tasks ?? []))
    const index = tasks.findIndex((t) => samePlace(t.location, current))
    const next = tasks[(index + 1) % tasks.length]
    if (next && !samePlace(next.location, current)) {
      await visitDeskLocation(next.location)
    } else {
      toast.info(views.some((row) => !row.view) ? desktopCopy('noResponse') : desktopCopy('noMore'))
    }
  } catch {
    toast.error(desktopCopy('unavailable'))
  } finally {
    jumping = false
  }
}
export async function returnToOrigin() {
  const where = readOrigin()
  if (where) {
    await visitDeskLocation(where, true)
  } else {
    toast.info(desktopCopy('noBack'))
  }
}
