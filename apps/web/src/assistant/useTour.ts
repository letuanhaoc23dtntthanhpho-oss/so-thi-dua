import { useSyncExternalStore } from 'react'
import { tourStore, type TourState } from './tour-store'

export function useTour(): TourState {
  return useSyncExternalStore(tourStore.subscribe, tourStore.getState, tourStore.getState)
}
