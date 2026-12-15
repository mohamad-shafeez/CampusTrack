import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Edit3, FolderTree, Plus, Power } from 'lucide-react';
import { toast } from 'sonner';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea
} from '@/components/ui';
import { apiFetch, ApiClientError } from '@/services/api-client';
import type { Category, Department } from '@/types';

type Tab = 'departments' | 'categories';

interface DepartmentForm {
  id?: string;
  name: string;
  code: string;
  description: string;
  isActive: boolean;
}

interface CategoryForm {
  id?: string;
  name: string;
  codePrefix: string;
  description: string;
  isActive: boolean;
}

const emptyDepartment: DepartmentForm = { name: '', code: '', description: '', isActive: true };
const emptyCategory: CategoryForm = { name: '', codePrefix: '', description: '', isActive: true };

export function DepartmentsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('departments');
  const [deptForm, setDeptForm] = useState<DepartmentForm>(emptyDepartment);
  const [catForm, setCatForm] = useState<CategoryForm>(emptyCategory);
  const [deptOpen, setDeptOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const departments = useQuery({
    queryKey: ['departments', 'private'],
    queryFn: () => apiFetch<{ departments: Department[] }>('/departments')
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<{ categories: Category[] }>('/categories')
  });

  function openDepartment(department?: Department) {
    setDeptForm(
      department
        ? {
            id: department.id,
            name: department.name,
            code: department.code,
            description: department.description ?? '',
            isActive: department.isActive
          }
        : emptyDepartment
    );
    setError('');
    setDeptOpen(true);
  }

  function openCategory(category?: Category) {
    setCatForm(
      category
        ? {
            id: category.id,
            name: category.name,
            codePrefix: category.codePrefix,
            description: category.description ?? '',
            isActive: category.isActive
          }
        : emptyCategory
    );
    setError('');
    setCatOpen(true);
  }

  async function saveDepartment(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch(deptForm.id ? `/departments/${deptForm.id}` : '/departments', {
        method: deptForm.id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: deptForm.name,
          code: deptForm.code,
          description: deptForm.description || undefined,
          isActive: deptForm.isActive
        })
      });
      toast.success(deptForm.id ? 'Department updated' : 'Department created');
      setDeptOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['departments'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The department could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function saveCategory(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiFetch(catForm.id ? `/categories/${catForm.id}` : '/categories', {
        method: catForm.id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: catForm.name,
          codePrefix: catForm.codePrefix,
          description: catForm.description || undefined,
          isActive: catForm.isActive
        })
      });
      toast.success(catForm.id ? 'Category updated' : 'Category created');
      setCatOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'The category could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleDepartment(department: Department) {
    try {
      await apiFetch(`/departments/${department.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !department.isActive })
      });
      toast.success(department.isActive ? 'Department deactivated' : 'Department activated');
      await queryClient.invalidateQueries({ queryKey: ['departments'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Status could not be changed.');
    }
  }

  async function toggleCategory(category: Category) {
    try {
      await apiFetch(`/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !category.isActive })
      });
      toast.success(category.isActive ? 'Category deactivated' : 'Category activated');
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Status could not be changed.');
    }
  }

  const deptRows = departments.data?.departments ?? [];
  const catRows = categories.data?.categories ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="College configuration"
        title="Departments & categories"
        description="Maintain the official department list and asset categories used by asset codes, reports, and scoped access."
        actions={
          <Button
            size="sm"
            onClick={() => (tab === 'departments' ? openDepartment() : openCategory())}
            leftIcon={<Plus className="h-3.5 w-3.5" />}
          >
            {tab === 'departments' ? 'New department' : 'New category'}
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Departments" value={deptRows.length} hint={`${deptRows.filter((row) => row.isActive).length} active`} icon={<Building2 className="h-5 w-5" />} />
        <StatCard label="Asset categories" value={catRows.length} hint={`${catRows.filter((row) => row.isActive).length} active`} icon={<FolderTree className="h-5 w-5" />} tone="brand" />
        <StatCard label="Registered assets" value={catRows.reduce((sum, row) => sum + (row._count?.assets ?? 0), 0)} hint="Across active and inactive categories" icon={<FolderTree className="h-5 w-5" />} tone="neutral" />
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-surface p-1">
        <button
          type="button"
          onClick={() => setTab('departments')}
          className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium ${tab === 'departments' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          <Building2 className="h-3.5 w-3.5" /> Departments
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium ${tab === 'categories' ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          <FolderTree className="h-3.5 w-3.5" /> Asset categories
        </button>
      </div>

      {tab === 'departments' ? (
        <Card>
          {departments.isLoading ? <div className="p-4"><LoadingState label="Loading departments…" /></div> : departments.isError ? (
            <div className="p-4"><ErrorState description="Departments could not be loaded." onRetry={() => void departments.refetch()} /></div>
          ) : deptRows.length === 0 ? (
            <EmptyState title="No departments" description="Create the first department to start registering assets." icon={<Building2 className="h-5 w-5" />} />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Code</TableHeaderCell>
                  <TableHeaderCell>People</TableHeaderCell>
                  <TableHeaderCell>Assets</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {deptRows.map((department) => (
                  <TableRow key={department.id}>
                    <TableCell>
                      <span className="font-medium text-slate-900">{department.name}</span>
                      {department.description ? <span className="mt-0.5 block max-w-md text-xs text-slate-500">{department.description}</span> : null}
                    </TableCell>
                    <TableCell><span className="font-mono text-xs text-slate-600">{department.code}</span></TableCell>
                    <TableCell>{department._count?.users ?? 0}</TableCell>
                    <TableCell>{department._count?.assets ?? 0}</TableCell>
                    <TableCell><Badge tone={department.isActive ? 'success' : 'muted'}>{department.isActive ? 'Active' : 'Inactive'}</Badge></TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openDepartment(department)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>Edit</Button>
                        <Button variant="ghost" size="sm" onClick={() => void toggleDepartment(department)} leftIcon={<Power className="h-3.5 w-3.5" />}>
                          {department.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ) : (
        <Card>
          {categories.isLoading ? <div className="p-4"><LoadingState label="Loading categories…" /></div> : categories.isError ? (
            <div className="p-4"><ErrorState description="Categories could not be loaded." onRetry={() => void categories.refetch()} /></div>
          ) : catRows.length === 0 ? (
            <EmptyState title="No categories" description="Create a category before registering assets." icon={<FolderTree className="h-5 w-5" />} />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Category</TableHeaderCell>
                  <TableHeaderCell>Code prefix</TableHeaderCell>
                  <TableHeaderCell>Assets</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {catRows.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell>
                      <span className="font-medium text-slate-900">{category.name}</span>
                      {category.description ? <span className="mt-0.5 block max-w-md text-xs text-slate-500">{category.description}</span> : null}
                    </TableCell>
                    <TableCell><span className="font-mono text-xs text-slate-600">{category.codePrefix}</span></TableCell>
                    <TableCell>{category._count?.assets ?? 0}</TableCell>
                    <TableCell><Badge tone={category.isActive ? 'success' : 'muted'}>{category.isActive ? 'Active' : 'Inactive'}</Badge></TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openCategory(category)} leftIcon={<Edit3 className="h-3.5 w-3.5" />}>Edit</Button>
                        <Button variant="ghost" size="sm" onClick={() => void toggleCategory(category)} leftIcon={<Power className="h-3.5 w-3.5" />}>
                          {category.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}

      <Dialog
        open={deptOpen}
        onClose={() => setDeptOpen(false)}
        title={deptForm.id ? 'Edit department' : 'New department'}
        description="Department codes appear in generated asset codes and cannot be reused casually."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeptOpen(false)}>Cancel</Button>
            <Button form="department-form" type="submit" loading={saving}>Save department</Button>
          </>
        }
      >
        <form id="department-form" className="space-y-4" onSubmit={saveDepartment}>
          <Input label="Name" value={deptForm.name} onChange={(event) => setDeptForm((value) => ({ ...value, name: event.target.value }))} required />
          <Input label="Code" value={deptForm.code} onChange={(event) => setDeptForm((value) => ({ ...value, code: event.target.value.toUpperCase() }))} placeholder="CSE" maxLength={12} required />
          <Textarea label="Description" value={deptForm.description} onChange={(event) => setDeptForm((value) => ({ ...value, description: event.target.value }))} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={deptForm.isActive} onChange={(event) => setDeptForm((value) => ({ ...value, isActive: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
            Active and available for new records
          </label>
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>

      <Dialog
        open={catOpen}
        onClose={() => setCatOpen(false)}
        title={catForm.id ? 'Edit category' : 'New asset category'}
        description="The code prefix is used as the category segment of generated asset codes."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatOpen(false)}>Cancel</Button>
            <Button form="category-form" type="submit" loading={saving}>Save category</Button>
          </>
        }
      >
        <form id="category-form" className="space-y-4" onSubmit={saveCategory}>
          <Input label="Name" value={catForm.name} onChange={(event) => setCatForm((value) => ({ ...value, name: event.target.value }))} required />
          <Input label="Code prefix" value={catForm.codePrefix} onChange={(event) => setCatForm((value) => ({ ...value, codePrefix: event.target.value.toUpperCase() }))} placeholder="LAP" maxLength={8} required />
          <Textarea label="Description" value={catForm.description} onChange={(event) => setCatForm((value) => ({ ...value, description: event.target.value }))} />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={catForm.isActive} onChange={(event) => setCatForm((value) => ({ ...value, isActive: event.target.checked }))} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
            Active and available for new assets
          </label>
          {error ? <p className="text-xs text-danger-700">{error}</p> : null}
        </form>
      </Dialog>
    </div>
  );
}
