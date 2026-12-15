import { Select } from '@/components/ui';
import { useCategories, useDepartments } from '@/hooks/useEntityOptions';

interface SelectControlProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  includeAll?: boolean;
  disabled?: boolean;
  required?: boolean;
}

export function DepartmentSelect({
  value,
  onChange,
  label = 'Department',
  includeAll = false,
  disabled = false,
  required = false,
  publicOnly = false
}: SelectControlProps & { publicOnly?: boolean }) {
  const departments = useDepartments({ publicOnly });
  return (
    <Select
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      required={required}
    >
      <option value="">{includeAll ? 'All departments' : 'Choose a department'}</option>
      {(departments.data?.departments ?? []).map((department) => (
        <option key={department.id} value={department.id}>
          {department.name} ({department.code})
        </option>
      ))}
    </Select>
  );
}

export function CategorySelect({
  value,
  onChange,
  label = 'Category',
  includeAll = false,
  disabled = false,
  required = false
}: SelectControlProps) {
  const categories = useCategories();
  return (
    <Select
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      required={required}
    >
      <option value="">{includeAll ? 'All categories' : 'Choose a category'}</option>
      {(categories.data?.categories ?? []).map((category) => (
        <option key={category.id} value={category.id}>
          {category.name} ({category.codePrefix})
        </option>
      ))}
    </Select>
  );
}
