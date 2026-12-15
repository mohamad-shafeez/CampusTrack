import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('foundation API', () => {
  it('returns a healthy API response', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      data: {
        status: 'ok',
        service: 'campustrack-api',
        version: '0.1.0'
      }
    });
    expect(typeof response.body.data.timestamp).toBe('string');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('returns the standard error envelope for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.'
    });
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('preserves a safe incoming request ID', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('x-request-id', 'foundation-test-123');

    expect(response.headers['x-request-id']).toBe('foundation-test-123');
  });

  it('rejects unsafe incoming request IDs by generating a new one', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('x-request-id', 'bad id with spaces');

    expect(response.headers['x-request-id']).not.toBe('bad id with spaces');
    expect(response.headers['x-request-id']).toMatch(/^[A-Za-z0-9._-]{8,128}$/);
  });
});
