import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  AreaCreateInput,
  AreaDto,
  AreaUpdateInput,
  EvaluationImpactDto,
  Paged,
  RoomCreateInput,
  RoomDto,
  RoomUpdateInput
} from '@sotd/shared'
import { apiFetch } from './client'

export const ROOMS_KEY = ['rooms'] as const
export const AREAS_KEY = ['areas'] as const

export function useRoomList(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString()
  return useQuery({
    queryKey: [...ROOMS_KEY, 'list', params],
    queryFn: () => apiFetch<Paged<RoomDto>>(`/rooms/list?${qs}`),
    placeholderData: keepPreviousData
  })
}
export function useAreaList(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString()
  return useQuery({
    queryKey: [...AREAS_KEY, 'list', params],
    queryFn: () => apiFetch<Paged<AreaDto>>(`/areas/list?${qs}`),
    placeholderData: keepPreviousData
  })
}
export const fetchRoomImpact = (id: string) =>
  apiFetch<EvaluationImpactDto>(`/rooms/${id}/delete-impact`)
export const fetchAreaImpact = (id: string) =>
  apiFetch<EvaluationImpactDto>(`/areas/${id}/delete-impact`)

function useResource<C, U>(base: '/rooms' | '/areas', key: readonly string[]) {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: key })
  return {
    create: useMutation({
      mutationFn: (body: C) => apiFetch(base, { method: 'POST', body }),
      onSuccess: done
    }),
    update: useMutation({
      mutationFn: (v: { id: string; body: U }) =>
        apiFetch(`${base}/${v.id}`, { method: 'PATCH', body: v.body }),
      onSuccess: done
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiFetch(`${base}/${id}`, { method: 'DELETE' }),
      onSuccess: done
    })
  }
}

export const useRoomMutations = () =>
  useResource<Pick<RoomCreateInput, 'name'> & Partial<RoomCreateInput>, RoomUpdateInput>(
    '/rooms',
    ROOMS_KEY
  )
export const useAreaMutations = () =>
  useResource<Pick<AreaCreateInput, 'name'> & Partial<AreaCreateInput>, AreaUpdateInput>(
    '/areas',
    AREAS_KEY
  )
