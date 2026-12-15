import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AssetStatusBadge, Button, EmptyState, Pagination } from './index';

describe('shared UI primitives', () => {
  it('renders a button and handles activation', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save changes</Button>);

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders accessible asset status labels', () => {
    render(<AssetStatusBadge status="UNDER_REPAIR" />);

    expect(screen.getByText('Under Repair')).toBeTruthy();
  });

  it('renders an empty state with its action', () => {
    render(
      <EmptyState
        title="No assets yet"
        description="Registered assets will appear here."
        action={<Button size="sm">Add asset</Button>}
      />
    );

    expect(screen.getByText('No assets yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add asset' })).toBeTruthy();
  });

  it('requests the next page from pagination controls', () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageSize={25} total={100} onPageChange={onPageChange} />);

    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));

    expect(onPageChange).toHaveBeenCalledWith(3);
  });
});
