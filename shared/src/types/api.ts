export interface ApiErrorDetail {
  path?: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[] | Record<string, unknown>;
    requestId?: string;
  };
}

export interface ApiSuccessBody<T> {
  data: T;
}

export interface HealthPayload {
  status: 'ok';
  service: 'campustrack-api';
  version: string;
  timestamp: string;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}
