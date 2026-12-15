import { useQuery } from '@tanstack/react-query';
import { apiFetch, toQuery } from '@/services/api-client';
import type { Asset, Category, Department, UserSummary } from '@/types';

export function useDepartments(options?: { publicOnly?: boolean }) {
  return useQuery({
    queryKey: ['departments', options?.publicOnly ? 'public' : 'private'],
    queryFn: () =>
      options?.publicOnly
        ? apiFetch<{ departments: Department[] }>('/public/departments')
        : apiFetch<{ departments: Department[] }>('/departments')
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<{ categories: Category[] }>('/categories')
  });
}

export function useDirectory(departmentId?: string) {
  return useQuery({
    queryKey: ['user-directory', departmentId ?? 'all'],
    queryFn: () =>
      apiFetch<{ users: UserSummary[] }>(`/users/directory${toQuery({ departmentId })}`)
  });
}

export function useBookableAssets() {
  return useQuery({
    queryKey: ['bookable-assets'],
    queryFn: () => apiFetch<{ assets: Asset[] }>('/assets/bookable')
  });
}
